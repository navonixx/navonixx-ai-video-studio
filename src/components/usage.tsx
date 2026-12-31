"use client";
import type { usage } from "../lib/videos.ts";
import { useLive } from "./api.ts";

export function UsagePage() {
  const { data, error } = useLive<{ usage: Awaited<ReturnType<typeof usage>> }>("/api/videos", () => false);
  const u = data?.usage;
  const rows = u ? [["Videos today", u.today.videos, u.limits.perDay, (n: number) => String(n)], ["Videos this month", u.month.videos, u.limits.perMonth, (n: number) => String(n)], ["AI cost today", u.today.usd, u.limits.aiPerDay, (n: number) => `$${n.toFixed(2)}`]] as const : [];
  return (
    <div className="grid max-w-2xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Usage</h1>
      {error && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-bad">{error}</p>}
      {u?.stopped && <p className="rounded-xl bg-bad-soft p-3 text-bad">Making videos is switched off by the emergency stop.</p>}
      {!u && !error && <p className="text-muted">Loading…</p>}
      {u && <div className="card grid gap-6 p-6">{rows.map(([t, n, max, show]) => <div key={t} className="grid gap-2"><div className="flex justify-between"><span className="font-medium">{t}</span><span className="tabular-nums text-muted">{show(n)} of {show(max)}</span></div><div role="meter" aria-label={t} aria-valuemin={0} aria-valuemax={max} aria-valuenow={n} className="h-2 overflow-hidden rounded-full bg-brand-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></div></div>)}</div>}
      {u && <p className="hint">New videos stop when a limit is reached. AI cost this month: ${u.month.usd.toFixed(2)} at list prices. Voice, drawing and storage are not in this number. Days follow UTC, so a new day starts at 5:30 in India.</p>}
    </div>
  );
}
