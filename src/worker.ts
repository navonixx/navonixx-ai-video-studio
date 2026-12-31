import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TooLong, UserError } from "./engine/errors.ts";
import { useLedger } from "./engine/gemini.ts";
import { readRepository } from "./engine/github.ts";
import { makeVideo } from "./engine/render.ts";
import { captureSite } from "./engine/site.ts";
import { sourceOfSite, sourceOfText, writeStoryboard, type Source } from "./engine/write.ts";
import { load, save } from "./lib/files.ts";
import { change } from "./lib/store.ts";
import { giveBack } from "./lib/people.ts";
import { bump } from "./lib/stats.ts";
import { count, OWNER, type Video } from "./lib/videos.ts";

/** Makes one video and stops. It gets only an id; everything else comes from the database. */
const id = process.argv[2] ?? "";
if (!/^[a-z0-9]{16}$/.test(id)) throw new Error("worker.ts needs a video id");
useLedger((usd) => count(0, usd));
const now = () => new Date().toISOString();
const update = (x: Partial<Video>) => change<Video>("videos", id, (v) => v && { ...v, ...x, updatedAt: now() });

let mine = false;
const job = await change<Video>("videos", id, (v) => { mine = v?.status === "Queued"; return v && (mine ? { ...v, status: "Working", step: "Starting", progress: 1, updatedAt: now() } : v); });
if (!job || !mine) { console.log("nothing to do for", id); process.exit(0); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-job-"));
const file = (n: string) => path.join(dir, n);
let last = 0;
/** At most every two seconds, and never in the way of the real work. */
const show = (progress: number, step: string) => { if (Date.now() - last < 2000) return; last = Date.now(); void update({ progress: Math.min(99, Math.round(progress)), step }).catch(() => {}); };
try {
  const { from, format, duration, voice, instructions } = job.request;
  let { board } = job;
  let usd = job.usd;
  let source: Source | null = null;
  const write = async (shorter: number) => {
    const w = await writeStoryboard(source!, { format, duration, voice, instructions }, { shorter });
    usd += w.usd;
    board = w.board;
    await update({ board, angle: w.angle, caption: w.caption, hashtags: w.hashtags, usd });
  };
  if (job.redraw && board) await Promise.all((["desktop.jpeg", "phone.jpeg"] as const).map((n) => load(id, n, file(n))));
  else {
    await update({ step: from.kind === "text" ? "Reading your description" : "Reading the link", progress: 4 });
    if (from.kind === "text") source = sourceOfText(from.name, from.text, from.address);
    else if (/^(https?:\/\/)?(www\.)?github\.com\//i.test(from.link)) source = (await readRepository(from.link)).source;
    else {
      source = sourceOfSite(await captureSite(from.link, dir));
      await Promise.all((["desktop.jpeg", "phone.jpeg"] as const).map((n) => save(id, n, file(n))));
    }
    await update({ step: "Writing the script", progress: 12 });
    await write(1);
  }
  const draw = () => makeVideo(board!, dir, dir, (p, step) => show(20 + p * 0.78, step));
  let made;
  try {
    made = await draw();
  } catch (e) {
    // Google's voice is sometimes slower than expected. The AI may shorten its own text once; a person's text is theirs.
    if (!(e instanceof TooLong) || !source) throw e;
    await write(0.8);
    made = await draw();
  }
  const voiceUsd = (made.characters * 30) / 1e6;
  await Promise.all([save(id, "video.mp4", made.video), save(id, "thumbnail.jpg", made.thumbnail), ...(made.subtitles ? [save(id, "subtitles.srt", made.subtitles)] : [])]);
  last = Infinity; // no late progress report may overwrite the result
  await change<Video>("videos", id, (v) => v && { ...v, status: "Ready", step: "Ready", progress: 100, version: v.version + 1, checks: made.checks, subtitles: Boolean(made.subtitles), usd: usd + voiceUsd, error: undefined, redraw: false, updatedAt: now() });
  if (job.version === 0 && job.owner !== OWNER) await bump({ ready: 1 });
  console.log("ready", id, JSON.stringify(made.seconds));
} catch (e) {
  last = Infinity;
  console.error("[worker]", id, e instanceof Error ? e.stack : e);
  await update({ status: "Failed", error: e instanceof UserError ? e.message : "Something went wrong on our side. Please try again." });
  // A free video that never came into being doesn't count as used.
  if (job.version === 0 && job.charged && job.owner !== OWNER) {
    await giveBack(job.owner);
    await update({ charged: false });
    await bump({ failed: 1 });
  }
  process.exitCode = e instanceof UserError ? 0 : 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
