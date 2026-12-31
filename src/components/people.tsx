"use client";
import { useState } from "react";
import type { Person } from "../lib/people.ts";
import type { Day } from "../lib/stats.ts";
import { api, useLive } from "./api.ts";

type Key = "visitors" | "started" | "asked" | "signups" | "subscribed";
const STEPS: [Key, string][] = [["visitors", "Opened the page"], ["started", "Started a video"], ["asked", "Were asked for an email"], ["signups", "Gave their email"], ["subscribed", "Subscribed"]];
const RANGES = [[1, "Today"], [7, "7 days"], [30, "30 days"], [90, "90 days"]] as const;

export function PeoplePage() {
  const { data, error, load } = useLive<{ days: Day[]; people: Person[] }>("/api/admin", () => false);
  const [range, setRange] = useState(7);
  const [problem, setProblem] = useState("");
  const [sure, setSure] = useState("");
  if (!data) return error ? <p role="alert" className="text-bad">{error}</p> : <p className="text-muted">Loading…</p>;
  const since = new Date(Date.now() - (range - 1) * 86_400_000).toISOString().slice(0, 10);
  const days = data.days.filter((d) => d.createdAt >= since);
  const sum = (k: Key | "downloads" | "failed" | "ready") => days.reduce((n, d) => n + (d[k] ?? 0), 0);
  const top = Math.max(1, ...STEPS.map(([k]) => sum(k)));
  const from: Record<string, number> = {};
  for (const d of days) for (const [k, n] of Object.entries(d.from)) from[k] = (from[k] ?? 0) + n;
  const known = data.people.filter((p) => p.email);
  const gone = Math.max(0, sum("asked") - sum("signups"));
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">People</h1>
        <div role="group" aria-label="Period" className="flex gap-1 rounded-xl border border-line bg-card p-1">{RANGES.map(([n, t]) => <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)} className={`rounded-lg px-3 py-1.5 font-medium ${range === n ? "bg-brand-soft text-brand" : "text-muted"}`}>{t}</button>)}</div>
      </div>
      {(problem || error) && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-bad">{problem || error}</p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-labelledby="funnel" className="card p-6">
          <h2 id="funnel" className="mb-5 font-semibold">From visit to subscriber</h2>
          <ol className="grid gap-4">{STEPS.map(([k, t], i) => {
            const n = sum(k);
            const before = i ? sum(STEPS[i - 1][0]) : 0;
            return <li key={k} className="grid gap-1.5"><div className="flex justify-between gap-3"><span>{t}</span><span className="tabular-nums"><b className="font-semibold">{n}</b>{before > 0 && <span className="text-muted"> ({Math.round((n / before) * 100)}%)</span>}</span></div><div className="h-2.5 rounded-full bg-brand-soft"><div className="h-full rounded-full bg-brand" style={{ width: `${(n / top) * 100}%` }} /></div></li>;
          })}</ol>
          <p className="hint mt-5">{gone} left at the email question. {sum("ready")} first videos finished, {sum("failed")} failed, {sum("downloads")} downloads. Percentages compare with the step above. Someone who asks to sign in without making a video skips steps.</p>
        </section>
        <section aria-labelledby="from" className="card p-6">
          <h2 id="from" className="mb-4 font-semibold">Where they came from</h2>
          {Object.keys(from).length ? <ul className="grid gap-2.5">{Object.entries(from).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => <li key={k} className="flex justify-between gap-3"><span className="truncate">{k === "direct" ? "Typed or unknown" : k}</span><span className="tabular-nums">{n}</span></li>)}</ul> : <p className="text-muted">No visitors in this period.</p>}
        </section>
      </div>
      <section aria-labelledby="list">
        <h2 id="list" className="mb-4 text-xl font-semibold tracking-tight">{known.length} {known.length === 1 ? "person" : "people"} with an email, {known.filter((p) => p.newsletter).length} subscribed</h2>
        {known.length === 0 ? <p className="text-muted">When someone adds their email, they appear here.</p> : (
          <div className="card relative overflow-x-auto"><table className="w-full text-left">
            <thead><tr className="border-b border-line text-muted">{["Name", "Email", "Subscribed", "Videos", "Made from", "Since", ""].map((h) => <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody>{known.map((p) => (
              <tr key={p.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3">{p.name}</td><td className="px-4 py-3">{p.email}</td><td className="px-4 py-3">{p.newsletter ? <span className="font-medium text-good">Yes</span> : "No"}</td><td className="px-4 py-3 tabular-nums">{p.total}</td>
                <td className="max-w-56 truncate px-4 py-3">{p.links.join(", ")}</td><td className="whitespace-nowrap px-4 py-3">{new Date(p.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">{sure === p.id ? <><button type="button" className="font-medium text-bad" onClick={async () => { setProblem(""); try { await api(`/api/admin?person=${p.id}`, "DELETE"); await load(); } catch (e) { setProblem((e as Error).message); } setSure(""); }}>Delete with videos</button><button type="button" className="ml-4" onClick={() => setSure("")}>Keep</button></> : <button type="button" className="text-muted hover:text-bad" onClick={() => setSure(p.id)}>Delete</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}
