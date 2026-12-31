import { randomBytes } from "node:crypto";
import { z } from "zod";
import { need } from "../engine/errors.ts";
import { DURATIONS, FORMATS, Storyboard, type Format } from "../engine/storyboard.ts";
import { BRAND_VOICE_IDS } from "../engine/voices.ts";
import { removeAll } from "./files.ts";
import { startWorker } from "./runner.ts";
import { change, get, newest } from "./store.ts";

export const Request = z.strictObject({
  from: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("link"), link: z.string().trim().min(4).max(300) }),
    z.strictObject({ kind: z.literal("text"), name: z.string().trim().min(1).max(80), address: z.string().trim().min(3).max(60), text: z.string().trim().min(40).max(6000) }),
  ]),
  format: z.enum(Object.keys(FORMATS) as [Format, ...Format[]]),
  duration: z.literal(DURATIONS),
  voice: z.enum(BRAND_VOICE_IDS).nullable(),
  instructions: z.string().trim().max(600).default(""),
});
export type Request = z.infer<typeof Request>;

export type Video = {
  id: string; request: Request; status: "Queued" | "Working" | "Ready" | "Failed"; step: string; progress: number;
  createdAt: string; updatedAt: string; error?: string;
  board?: Storyboard; angle?: string; caption?: string; hashtags?: string[];
  /** Goes up with every finished film, so browsers don't show an old one. */
  version: number; checks?: { name: string; ok: boolean; value: string }[]; subtitles?: boolean; usd: number;
  /** Draw the stored storyboard again, without asking the AI. */
  redraw?: boolean;
};

const now = () => new Date().toISOString();
const LOST_MS = 16 * 60_000;
/** A job that hasn't been heard of for longer than it may run was stopped from outside. */
const aged = (v: Video): Video => ((v.status === "Working" || v.status === "Queued") && Date.parse(v.updatedAt) < Date.now() - LOST_MS ? { ...v, status: "Failed", error: "This was interrupted. Please try again." } : v);
const busy = (v: Video) => v.status === "Queued" || v.status === "Working";

export const videos = async () => (await newest<Video>("videos", 60)).map(aged);
export async function video(id: string) {
  need(/^[a-z0-9]{16}$/.test(id), "No video with that id");
  const v = await get<Video>("videos", id);
  need(v, "No video with that id");
  return aged(v);
}

/** Hard limits, counted in the database. Budget alerts at Google don't stop anything; this does. */
export const LIMITS = () => ({ perDay: Number(process.env.VIDEOS_PER_DAY || 20), perMonth: Number(process.env.VIDEOS_PER_MONTH || 300), atOnce: 3, aiPerDay: Number(process.env.AI_DAILY_USD || 1) });
export type Spend = { videos: number; usd: number };
const day = () => now().slice(0, 10);
const month = () => now().slice(0, 7);
export async function usage() {
  const [d, m] = await Promise.all([get<Spend>("spend", day()), get<Spend>("spend", month())]);
  return { today: { videos: d?.videos ?? 0, usd: d?.usd ?? 0 }, month: { videos: m?.videos ?? 0, usd: m?.usd ?? 0 }, limits: LIMITS(), stopped: process.env.AI_STOP === "1" };
}
/** Adds to today and this month. `check` may refuse by throwing; then nothing is counted. */
export async function count(videos: number, usd: number) {
  const add = (limit?: (s: Spend) => void) => (old: Spend | null) => { const s = { videos: (old?.videos ?? 0) + videos, usd: Math.max(0, (old?.usd ?? 0) + usd) }; limit?.(s); return s; };
  const l = LIMITS();
  need(videos <= 0 || process.env.AI_STOP !== "1", "Making videos is switched off by the emergency stop");
  await change<Spend>("spend", day(), add((s) => { need(videos <= 0 || s.videos <= l.perDay, `Today's limit of ${l.perDay} videos is reached`); need(usd <= 0 || s.usd <= l.aiPerDay, `Today's AI limit of $${l.aiPerDay} is reached`); }));
  try {
    await change<Spend>("spend", month(), add((s) => need(videos <= 0 || s.videos <= l.perMonth, `This month's limit of ${l.perMonth} videos is reached`)));
  } catch (e) {
    await change<Spend>("spend", day(), (old) => old && { videos: old.videos - videos, usd: Math.max(0, old.usd - usd) });
    throw e;
  }
}

async function start(v: Video) {
  need((await videos()).filter((x) => busy(x) && x.id !== v.id).length < LIMITS().atOnce, `${LIMITS().atOnce} videos are already being made. Wait until one is ready.`);
  await count(1, 0);
  await change<Video>("videos", v.id, () => v);
  try {
    await startWorker(v.id);
  } catch (e) {
    console.error("[start]", e instanceof Error ? e.message : e);
    await count(-1, 0);
    await change<Video>("videos", v.id, (x) => x && { ...x, status: "Failed", error: "The video maker couldn't be started. Try again in a minute.", updatedAt: now() });
  }
  return video(v.id);
}

export async function create(input: unknown) {
  const request = Request.parse(input);
  const id = [...randomBytes(16)].map((b) => (b % 36).toString(36)).join("");
  return start({ id, request, status: "Queued", step: "Waiting to start", progress: 0, createdAt: now(), updatedAt: now(), version: 0, usd: 0 });
}
/** Draws the video again, with the person's own changes when there are any. */
export async function redraw(id: string, board?: unknown) {
  const v = await video(id);
  need(!busy(v), "This video is still being made");
  const next = board === undefined ? v.board : Storyboard.parse(board);
  if (next) {
    need(next.scenes.every((s) => (s.kind !== "laptop" && s.kind !== "phone") || v.request.from.kind === "link"), "There is no picture for a laptop or phone scene");
  }
  return start({ ...v, board: next, redraw: Boolean(next), status: "Queued", step: "Waiting to start", progress: 0, error: undefined, updatedAt: now() });
}
export async function erase(id: string) {
  need(!busy(await video(id)), "This video is still being made");
  await removeAll(id);
  await change("videos", id, () => null);
}
