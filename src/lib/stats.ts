import { connection, mac } from "./secret.ts";
import { allow, change } from "./store.ts";

/** What happened on one day (UTC). Only totals: nothing here points to a person. */
export type Day = { createdAt: string; visits: number; visitors: number; started: number; ready: number; failed: number; downloads: number; asked: number; signups: number; subscribed: number; from: Record<string, number> };
export type Count = Exclude<keyof Day, "createdAt" | "from">;
export const EMPTY: Omit<Day, "createdAt"> = { visits: 0, visitors: 0, started: 0, ready: 0, failed: 0, downloads: 0, asked: 0, signups: 0, subscribed: 0, from: {} };

/** Counting must never get in the way of the thing being counted. */
export async function bump(add: Partial<Record<Count, number>>, from?: string) {
  const createdAt = new Date().toISOString().slice(0, 10);
  try {
    await change<Day>("stats", createdAt, (old) => {
      const d: Day = { ...EMPTY, ...old, createdAt, from: { ...old?.from } };
      for (const [k, n] of Object.entries(add)) d[k as Count] += n;
      if (from && (from in d.from || Object.keys(d.from).length < 40)) d.from[from] = (d.from[from] ?? 0) + 1;
      return d;
    });
  } catch (e) {
    console.error("[stats]", e instanceof Error ? e.message : e);
  }
}
/** One page view. The same browser on the same connection is one visitor a day, without a cookie. */
export async function visit(ip: string, agent: string, from: string) {
  const c = connection(ip);
  if (!(await allow(`visits-${c}`, 100, 86_400_000))) return;
  const first = await allow(`seen-${mac("seen", `${c} ${agent}`).slice(0, 24)}`, 1, 86_400_000);
  const host = /^[a-z0-9.-]{3,60}$/.test(from) ? from.replace(/^www\./, "") : "direct";
  await bump({ visits: 1, visitors: first ? 1 : 0 }, first ? host : undefined);
}
