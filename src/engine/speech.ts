import { need, UserError } from "./errors.ts";
import { googleToken, payer } from "./google.ts";

export const RATE = 24_000;
export type Word = { text: string; start: number; end: number; stop?: boolean };
export type Cue = { start: number; end: number; text: string };

/** One sentence in exactly this voice, as 16-bit mono samples. */
export async function synthesize(text: string, voice: string): Promise<Int16Array> {
  const key = process.env.GOOGLE_TTS_API_KEY;
  const access: Record<string, string> = key ? { "X-Goog-Api-Key": key } : { Authorization: `Bearer ${await googleToken()}`, ...payer() };
  for (let attempt = 1; ; attempt++) {
    const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST", headers: { ...access, "Content-Type": "application/json" }, signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({ input: { text }, voice: { languageCode: "en-US", name: voice }, audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: RATE } }),
    });
    if (r.ok) {
      const wav = Buffer.from(((await r.json()) as { audioContent?: string }).audioContent ?? "", "base64");
      const at = wav.toString("latin1", 0, 4) === "RIFF" ? wav.indexOf("data", 12, "latin1") + 8 : 0;
      need(wav.length - at > RATE / 5, "Google sent back an empty recording");
      const pcm = new Int16Array((wav.length - at) >> 1);
      for (let i = 0; i < pcm.length; i++) pcm[i] = wav.readInt16LE(at + i * 2);
      return trim(pcm);
    }
    // Google's own message can contain project numbers, so only the status goes on.
    if (attempt >= 3 || (r.status !== 429 && r.status < 500)) throw new UserError(`Google couldn't speak this text (${r.status})`);
    await new Promise((f) => setTimeout(f, attempt * 1500));
  }
}

/** Captions show the text as written; the voice gets a version it pronounces correctly. */
export const spokenForm = (s: string) => s.replace(/\bAI\b/g, "A.I.").replace(/\b([a-z0-9-]+)\.(com|in|io|ai|app|dev|co|org|net)\b/gi, "$1 dot $2");

export function sentences(text: string) {
  const out: string[] = [];
  for (const { segment } of new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)) if (segment.trim()) out.push(segment.trim());
  return out;
}

const STEP = RATE / 100;
/** Loudness every 10 ms, and where sound starts and ends. */
function envelope(pcm: Int16Array, share: number) {
  const level = Array.from({ length: Math.floor(pcm.length / STEP) }, (_, i) => {
    let sum = 0;
    for (let j = i * STEP; j < (i + 1) * STEP; j++) sum += pcm[j] * pcm[j];
    return Math.sqrt(sum / STEP);
  });
  const quiet = Math.max(40, level.reduce((a, b) => Math.max(a, b), 0) * share);
  return { level, quiet, first: level.findIndex((x) => x > quiet), last: level.findLastIndex((x) => x > quiet) };
}
function trim(pcm: Int16Array) {
  const { first, last } = envelope(pcm, 0.02);
  return first < 0 ? pcm : pcm.subarray(Math.max(0, first - 4) * STEP, Math.min(pcm.length, (last + 10) * STEP));
}

/**
 * When each word is spoken. A sentence's start and end are measured in the recording. Inside it, words share the
 * spoken time by length and the pauses that were really heard are skipped, so this part is an estimate.
 */
export function timeWords(text: string, pcm: Int16Array): Word[] {
  const { level, quiet, first, last } = envelope(pcm, 0.06);
  const [from, to] = first < 0 ? [0, level.length] : [first, last + 1];
  const pauses: [number, number][] = [];
  for (let i = from; i < to; i++) {
    let j = i;
    while (j < to && level[j] <= quiet) j++;
    if (j - i >= 12) pauses.push([i, j]);
    i = Math.max(i, j - 1);
  }
  const spoken = to - from - pauses.reduce((n, [a, b]) => n + b - a, 0);
  const at = (share: number, end: boolean) => {
    let t = from + share * spoken;
    for (const [a, b] of pauses) if (end ? t > a + 0.5 : t >= a - 0.5) t += b - a;
    return t / 100;
  };
  const words = text.split(/\s+/);
  const weight = words.map((w) => 1.5 + w.replace(/[^\p{L}]/gu, "").length + w.replace(/\D/g, "").length * 4);
  const total = weight.reduce((a, b) => a + b, 0);
  let said = 0;
  return words.map((w, i) => ({ text: w, start: at(said / total, false), end: at((said += weight[i]) / total, true), ...(i === words.length - 1 ? { stop: true } : {}) }));
}

/** Short captions that never cross a sentence. */
export function captions(words: Word[], maxWords: number, maxChars: number): Cue[] {
  const groups: Word[][] = [];
  for (const w of words) {
    const now = groups.at(-1);
    const chars = now?.reduce((n, x) => n + x.text.length + 1, 0) ?? 0;
    if (!now || now.at(-1)!.stop || now.length >= maxWords || chars + w.text.length > maxChars || (now.length > 1 && /[,;:]$/.test(now.at(-1)!.text))) groups.push([w]);
    else now.push(w);
  }
  // A lonely last word reads better with its neighbours.
  for (let i = groups.length - 1; i > 0; i--) if (groups[i].length === 1 && !groups[i - 1].at(-1)!.stop && [...groups[i - 1], ...groups[i]].reduce((n, x) => n + x.text.length + 1, 0) <= maxChars + 8) groups[i - 1].push(...groups.splice(i, 1)[0]);
  return groups.map((g, i) => {
    const end = g.at(-1)!.end;
    const next = groups[i + 1]?.[0].start;
    return { start: g[0].start, end: next !== undefined && next - end < 0.4 ? next : end + 0.2, text: g.map((w) => w.text).join(" ") };
  });
}

const stamp = (t: number) => new Date(Math.round(Math.max(0, t) * 1000)).toISOString().slice(11, 23).replace(".", ",");
export const srt = (cues: Cue[]) => cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");

export function wav(channels: (Int16Array | Float32Array)[], rate: number) {
  const n = channels[0].length;
  const b = Buffer.alloc(44 + n * 2 * channels.length);
  b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(channels.length, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * channels.length, 28); b.writeUInt16LE(2 * channels.length, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(b.length - 44, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (const c of channels) o = b.writeInt16LE(c instanceof Int16Array ? c[i] : Math.round(Math.tanh(c[i]) * 32000), o);
  return b;
}
