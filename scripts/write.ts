import fs from "node:fs";
import type { Model } from "../src/engine/gemini.ts";
import { readRepository } from "../src/engine/github.ts";
import { sourceOfSite, writeStoryboard } from "../src/engine/write.ts";

/** write.ts <site.json | github link> <storyboard.json> [format] [seconds] [voice] [model] */
const [from, out, format = "vertical", seconds = "20", voice = "navonixx", model] = process.argv.slice(2);
const src = from.includes("github.com") ? (await readRepository(from)).source : sourceOfSite(JSON.parse(fs.readFileSync(from, "utf8")));
const t = Date.now();
const w = await writeStoryboard(src, { format: format as "vertical", duration: Number(seconds) as 20, voice: voice as "navonixx" }, { model: model as Model });
fs.writeFileSync(out, JSON.stringify(w.board, null, 2));
console.log(`## ${w.model} | ${((Date.now() - t) / 1000).toFixed(1)}s | $${w.usd.toFixed(5)} | tries ${w.tries} | tokens ${JSON.stringify(w.tokens)}\nAngle: ${w.angle}`);
for (const s of w.board.scenes) console.log(`- ${s.kind}: ${"kicker" in s && s.kicker ? `(${s.kicker}) ` : ""}${s.headline}${"items" in s ? ` [${s.items.join(" / ")}]` : ""}${"body" in s && s.body ? ` | ${s.body}` : ""}${"button" in s ? ` | ${s.button} | ${s.address}` : ""}\n    "${s.narration}"`);
console.log(`Caption: ${w.caption}\n${w.hashtags.join(" ")}`);
