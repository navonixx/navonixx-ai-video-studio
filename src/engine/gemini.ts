import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { need, UserError } from "./errors.ts";
import { googleToken, payer } from "./google.ts";

/** US$ per million tokens [in, out], Vertex AI list prices for standard global use, read 31 December 2026 (3.8 Flash: from 1 January 2027). */
const PRICE = { "gemini-3.5-flash-lite": [0.3, 2.5], "gemini-3.5-flash": [1.5, 9], "gemini-3.7-flash": [1.5, 7.5], "gemini-3.8-flash": [1.5, 7.5] } as const;
export type Model = keyof typeof PRICE;
/** Which model does what. "routine" is for short, simple jobs. */
export const model = (job: "routine" | "creative"): Model => {
  const name = process.env[job === "routine" ? "GEMINI_ROUTINE_MODEL" : "GEMINI_CREATIVE_MODEL"] || (job === "routine" ? "gemini-3.5-flash-lite" : "gemini-3.5-flash");
  need(name in PRICE, `The model ${name} has no price entry, so its cost can't be limited`);
  return name as Model;
};
export const cost = (m: Model, input: number, output: number) => (input * PRICE[m][0] + output * PRICE[m][1]) / 1e6;

const DATA = () => process.env.DATA_DIR || "output/data";
/** A storyboard needs about 500. A model that runs away stops here. */
const MAX_OUT = 3000;

/** What was spent today: in a file for the command line; the web app puts its database here with useLedger. */
const ledger = () => path.join(DATA(), `spend-${new Date().toISOString().slice(0, 10)}.json`);
const spent = (): number => { try { return JSON.parse(fs.readFileSync(ledger(), "utf8")).usd; } catch { return 0; } };
type Ledger = (usd: number) => Promise<void> | void;
let ledgerOf: Ledger = fileLedger;
export const useLedger = (l: Ledger) => { ledgerOf = l; };
export async function book(usd: number) {
  need(usd <= 0 || process.env.AI_STOP !== "1", "AI generation is switched off by the emergency stop");
  await ledgerOf(usd);
}
function fileLedger(usd: number) {
  const next = spent() + usd;
  const limit = Number(process.env.AI_DAILY_USD || 1);
  need(usd <= 0 || next <= limit, `Today's AI limit of $${limit} is reached`);
  fs.mkdirSync(DATA(), { recursive: true });
  fs.writeFileSync(ledger(), JSON.stringify({ usd: Math.max(0, next) }));
}

/** Gemini understands anyOf and enum where zod writes oneOf and const. */
export const jsonSchema = (s: z.ZodType) => JSON.parse(JSON.stringify(z.toJSONSchema(s, { io: "input" }), (k, v) => (k === "$schema" ? undefined : v && typeof v === "object" && !Array.isArray(v) && "const" in v ? { type: typeof v.const, enum: [v.const] } : v)).replaceAll('"oneOf"', '"anyOf"'));

export type Answer = { data: unknown; usd: number; model: Model; cached: boolean; tokens: [number, number] };

/** One question, one JSON answer. Never loops by itself: a dropped connection is tried once more, nothing else is. */
export async function ask(o: { model: Model; system: string; user: string; schema: z.ZodType; fresh?: boolean }): Promise<Answer> {
  const schema = jsonSchema(o.schema);
  const key = createHash("sha256").update(JSON.stringify([o.model, o.system, o.user, schema])).digest("hex");
  const cache = path.join(DATA(), "answers", `${key}.json`);
  if (!o.fresh && fs.existsSync(cache)) return { ...JSON.parse(fs.readFileSync(cache, "utf8")), usd: 0, cached: true };

  const project = process.env.GOOGLE_CLOUD_PROJECT;
  need(project, "GOOGLE_CLOUD_PROJECT is missing");
  const token = await googleToken().catch(() => null);
  need(token, "Google Cloud isn't signed in");
  // The highest possible price is booked first and corrected afterwards, so parallel jobs can't slip past the limit.
  const worst = cost(o.model, (o.system.length + o.user.length + JSON.stringify(schema).length) / 2, MAX_OUT);
  await book(worst);
  let real = 0;
  try {
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(`https://aiplatform.googleapis.com/v1/projects/${project}/locations/global/publishers/google/models/${o.model}:generateContent`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...payer() }, signal: AbortSignal.timeout(90_000),
        body: JSON.stringify({ systemInstruction: { parts: [{ text: o.system }] }, contents: [{ role: "user", parts: [{ text: o.user }] }], generationConfig: { maxOutputTokens: MAX_OUT, responseMimeType: "application/json", responseJsonSchema: schema, thinkingConfig: { thinkingLevel: "low" } } }),
      });
      if (!r.ok) {
        if (process.env.DEBUG) console.error("[gemini]", r.status, (await r.text()).slice(0, 600));
        if (attempt === 1 && (r.status === 429 || r.status >= 500)) { await new Promise((f) => setTimeout(f, 3000)); continue; }
        throw new UserError(`Gemini didn't answer (${r.status})`);
      }
      const d = (await r.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string }; usageMetadata?: Record<string, number> };
      const u = d.usageMetadata ?? {};
      const tokens: [number, number] = [u.promptTokenCount ?? 0, (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)];
      real = cost(o.model, ...tokens);
      const c = d.candidates?.[0];
      if (process.env.DEBUG && c?.finishReason !== "STOP") { const all = c?.content?.parts?.map((p) => p.text ?? "").join("") ?? ""; console.error("[gemini] cut off:", all.slice(0, 700), "...", all.slice(-200), JSON.stringify(u)); }
      need(c?.finishReason === "STOP", `Gemini stopped before it was finished (${c?.finishReason ?? d.promptFeedback?.blockReason ?? "no answer"}, ${tokens[1]} tokens)`);
      const text = c.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
      let data: unknown;
      try { data = JSON.parse(text); } catch { throw new UserError("Gemini's answer couldn't be read"); }
      const answer: Answer = { data, usd: real, model: o.model, cached: false, tokens };
      fs.mkdirSync(path.dirname(cache), { recursive: true });
      fs.writeFileSync(cache, JSON.stringify(answer));
      return answer;
    }
  } finally {
    await book(real - worst);
  }
}
