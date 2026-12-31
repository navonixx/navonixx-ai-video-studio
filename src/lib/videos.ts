import { randomBytes } from "node:crypto";
import { z } from "zod";
import { need, NeedEmail } from "../engine/errors.ts";
import { DURATIONS, FORMATS, Storyboard, type Format } from "../engine/storyboard.ts";
import { BRAND_VOICE_IDS } from "../engine/voices.ts";
import type { Who } from "./auth.ts";
import { removeAll } from "./files.ts";
import { charge, giveBack, type Person } from "./people.ts";
import { startWorker } from "./runner.ts";
import { connection } from "./secret.ts";
import { bump } from "./stats.ts";
import { allow, change, get, newest, passed, where } from "./store.ts";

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

export const OWNER = "owner";
export type Video = {
  id: string;
  /** "owner", or the id of the person or visitor it belongs to. */
  owner: string;
  /** It used up a free video. */
  charged?: boolean;
  /** How often it was drawn again. */
  edits?: number;
  /** Deleted after this moment. */
  expires?: string;
  request: Request; status: "Queued" | "Working" | "Ready" | "Failed"; step: string; progress: number;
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
const aged = (old: Video): Video => {
  const v = { ...old, owner: old.owner ?? OWNER }; // videos from before there were visitors
  return (v.status === "Working" || v.status === "Queued") && Date.parse(v.updatedAt) < Date.now() - LOST_MS ? { ...v, status: "Failed", error: "This was interrupted. Please try again." } : v;
};
const busy = (v: Video) => v.status === "Queued" || v.status === "Working";

/** The owner sees everything, everyone else only their own. */
export async function videos(who: Who | null) {
  if (!who) return [];
  const list = who.kind === "owner" ? await newest<Video>("videos", 60) : await where<Video>("videos", "owner", who.id, 60);
  return list.map(aged).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function video(id: string, who: Who | null) {
  need(/^[a-z0-9]{16}$/.test(id), "No video with that id");
  const v = await get<Video>("videos", id);
  // The same answer for "doesn't exist" and "isn't yours".
  need(v && who && (who.kind === "owner" || v.owner === who.id), "No video with that id");
  return aged(v);
}

/** What the browser gets: costs and bookkeeping are only for the owner. */
export const shown = (v: Video, who: Who | null): Video => (who?.kind === "owner" ? v : { ...v, owner: "", usd: 0, angle: undefined, charged: undefined });

/** Hard limits, counted in the database. Budget alerts at Google don't stop anything; this does. */
export const LIMITS = () => ({ perDay: Number(process.env.VIDEOS_PER_DAY || 20), perMonth: Number(process.env.VIDEOS_PER_MONTH || 300), atOnce: 4, keptForOwner: 5, aiPerDay: Number(process.env.AI_DAILY_USD || 1) });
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

const DAY = 86_400_000;
const until = (who: Who) => (who.kind === "owner" ? undefined : new Date(Date.now() + (who.kind === "user" ? 60 : 7) * DAY).toISOString());
const MAX_EDITS = 3;

/** What strangers may do in one day, whatever cookies they throw away. */
async function gate(who: Who, ip: string, isNew: boolean) {
  if (who.kind === "owner") return;
  const l = LIMITS();
  need((await usage()).today.videos < l.perDay - l.keptForOwner, "Today's free videos are all taken. Please come back tomorrow.");
  const c = connection(ip);
  need(await allow(`tries-${c}`, 12, DAY), "That's the most videos for one connection today. Please come back tomorrow.");
  if (isNew && who.kind === "visitor") {
    if (!(await allow(`first-${c}`, 3, DAY))) throw new NeedEmail("The free videos without an email are used on this connection. Add your email to make more.");
  }
}

async function start(v: Video, who: Who) {
  const running = (await newest<Video>("videos", 60)).map(aged).filter((x) => busy(x) && x.id !== v.id);
  need(who.kind === "owner" || !running.some((x) => x.owner === who.id), "Your other video is still being made. Wait until it is ready.");
  need(running.length < LIMITS().atOnce, "Several videos are being made right now. Please try again in a minute.");
  const pays = who.kind !== "owner" && v.version === 0 && !v.charged;
  if (pays) await charge(who.id, v.request.from.kind === "link" ? v.request.from.link : v.request.from.address);
  const undo = async () => { if (pays) await giveBack(who.id); };
  try {
    await count(1, 0);
  } catch (e) {
    await undo();
    throw e;
  }
  await change<Video>("videos", v.id, () => ({ ...v, charged: v.charged || pays, expires: v.owner === OWNER ? undefined : (until(who) ?? v.expires) }));
  try {
    await startWorker(v.id);
  } catch (e) {
    console.error("[start]", e instanceof Error ? e.message : e);
    await Promise.all([count(-1, 0), undo()]);
    await change<Video>("videos", v.id, (x) => x && { ...x, charged: v.charged, status: "Failed", error: "The video maker couldn't be started. Try again in a minute.", updatedAt: now() });
  }
  return video(v.id, who);
}

export async function create(input: unknown, who: Who, ip: string) {
  const request = Request.parse(input);
  await gate(who, ip, true);
  const id = [...randomBytes(16)].map((b) => (b % 36).toString(36)).join("");
  const v = await start({ id, owner: who.id, request, status: "Queued", step: "Waiting to start", progress: 0, createdAt: now(), updatedAt: now(), version: 0, usd: 0 }, who);
  if (who.kind !== "owner") await bump({ started: 1 });
  await sweep().catch((e) => console.error("[sweep]", e instanceof Error ? e.message : e));
  return v;
}
/** Draws the video again, with the person's own changes when there are any. */
export async function redraw(id: string, who: Who, ip: string, board?: unknown) {
  const v = await video(id, who);
  need(!busy(v), "This video is still being made");
  need(who.kind === "owner" || (v.edits ?? 0) < MAX_EDITS, `A free video can be made again ${MAX_EDITS} times. Start a new one to change more.`);
  const next = board === undefined ? v.board : Storyboard.parse(board);
  if (next) {
    need(next.scenes.every((s) => (s.kind !== "laptop" && s.kind !== "phone") || v.request.from.kind === "link"), "There is no picture for a laptop or phone scene");
    // The rest of the storyboard was fixed when the video was asked for.
    need(!v.board || (next.format === v.board.format && next.duration === v.board.duration), "The shape and length can't be changed afterwards");
  }
  await gate(who, ip, false);
  return start({ ...v, edits: (v.edits ?? 0) + 1, board: next, redraw: Boolean(next), status: "Queued", step: "Waiting to start", progress: 0, error: undefined, updatedAt: now() }, who);
}
export async function erase(id: string, who: Who) {
  need(!busy(await video(id, who)), "This video is still being made");
  await remove(id);
}
async function remove(id: string) {
  await removeAll(id);
  await change("videos", id, () => null);
}
/** Removes what has passed its date, a little at a time. */
async function sweep() {
  for (const id of await passed("videos", "expires", 10)) await remove(id);
  await Promise.all((await passed("temp", "until", 40)).map((id) => change("temp", id, () => null)));
}

/** After signing in, the videos made before belong to the person. */
export async function claim(visitor: string, user: string) {
  const expires = until({ kind: "user", id: user });
  for (const v of await where<Video>("videos", "owner", visitor, 20)) await change<Video>("videos", v.id, (x) => x && { ...x, owner: user, expires });
  const before = await get<Person>("people", visitor);
  if (!before) return;
  await change<Person>("people", user, (p) => p && { ...p, total: p.total + before.total, links: [...new Set([...p.links, ...before.links])].slice(0, 10) });
  await change("people", visitor, () => null);
}
/** Deletes a person with everything they made. */
export async function forget(id: string) {
  need(/^[uv][0-9a-f]{24}$/.test(id), "No such person");
  for (const v of await where<Video>("videos", "owner", id, 200)) await remove(v.id);
  await change("people", id, () => null);
}
