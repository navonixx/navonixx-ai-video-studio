"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { BRAND_VOICES } from "../engine/voices.ts";
import type { Video } from "../lib/videos.ts";
import { api, ApiError, useLive } from "./api.ts";
import { videos as count } from "./ask-email.tsx";
import { Demos } from "./demos.tsx";
import { useMe } from "./me.tsx";

type Data = { videos: Video[] };
export const busy = (v: Video) => v.status === "Queued" || v.status === "Working";
export const RATIO = { landscape: "aspect-video", vertical: "aspect-[9/16]", square: "aspect-square" };
const nameOf = (v: Video) => v.board?.title || (v.request.from.kind === "link" ? v.request.from.link.replace(/^https?:\/\/(www\.)?/, "") : v.request.from.name);

export function Progress({ v }: { v: Video }) {
  return (
    <div className="grid gap-2">
      <div className="flex justify-between gap-3 text-[15px]"><span>{v.step}</span><span className="tabular-nums text-muted">{v.progress}%</span></div>
      <div role="progressbar" aria-label={v.step} aria-valuenow={v.progress} className="h-2 overflow-hidden rounded-full bg-brand-soft"><div className="h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${Math.max(3, v.progress)}%` }} /></div>
    </div>
  );
}

export function Home() {
  const { me } = useMe();
  const { data, error } = useLive<Data>("/api/videos", (d) => d.videos.some(busy));
  const owner = me.kind === "owner";
  return (
    <div className="grid gap-12">
      {owner ? <New /> : (
        <div className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_270px]">
          <div className="grid gap-7">
            <div>
              <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">Turn your website into a promo video</h1>
              <p className="mt-4 max-w-xl text-lg text-muted">Paste your link. In about two minutes you get a short video with voice, music and subtitles, ready for Reels, Shorts and TikTok.</p>
            </div>
            <New />
          </div>
          <figure className="mx-auto w-full max-w-[250px]">
            <video src="/sample.mp4" poster="/sample.jpg" controls playsInline preload="none" className="aspect-[9/16] w-full rounded-3xl bg-black shadow-xl" />
            <figcaption className="hint mt-3 text-center">Made with this tool from navonixx.com</figcaption>
          </figure>
        </div>
      )}
      {(owner || error || Boolean(data?.videos.length)) && (
        <section aria-labelledby="list">
          <h2 id="list" className="mb-4 text-xl font-semibold tracking-tight">{owner ? "All videos" : "Your videos"}</h2>
          {error && <p role="alert" className="mb-4 rounded-xl bg-bad-soft p-3 text-bad">{error}</p>}
          {!data ? !error && <p className="text-muted">Loading…</p> : !data.videos.length ? <p className="text-muted">Nothing here yet. A video takes about two minutes.</p> : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.videos.map((v) => (
                <li key={v.id}>
                  <Link href={`/videos/${v.id}`} className="card block overflow-hidden hover:border-brand">
                    <div className="flex h-52 items-center justify-center bg-brand-soft p-3">
                      {v.version > 0 && !busy(v) ? <img src={`/api/videos/${v.id}/thumbnail.jpg?v=${v.version}`} alt="" className={`max-h-full max-w-full rounded-lg object-cover ${v.request.format === "landscape" ? "w-full" : "h-full"} ${RATIO[v.request.format]}`} /> : busy(v) ? <div className="w-full px-4"><Progress v={v} /></div> : <span className="font-medium text-bad">Failed</span>}
                    </div>
                    <div className="p-4"><p className="truncate font-medium">{nameOf(v)}</p><p className="hint">{v.request.duration} seconds, {v.request.format}, {new Date(v.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{owner && v.owner !== "owner" ? `, ${v.owner.startsWith("u") ? "by a person with email" : "by a visitor"}` : ""}</p></div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!owner && Boolean(data?.videos.length) && <p className="hint mt-4">{me.kind === "user" ? "Videos are kept for 60 days." : "Videos are kept for 7 days in this browser. With your email you keep them for 60 days and can open them anywhere."}</p>}
        </section>
      )}
      {!owner && <Demos />}
    </div>
  );
}

/** Public visitors choose by sound; the owner sees which brand each fixed voice belongs to. */
const PUBLIC_VOICES = [["navonixx", "Male voice 1"], ["ethan-alderwell", "Male voice 2"], ["navocode", "Male voice 3"], ["roninverse", "Male voice 4"], ["olivia-bennett", "Female voice"]] as const;
const SHAPES = [["vertical", "Vertical", "h-8 w-[18px]"], ["square", "Square", "h-6 w-6"], ["landscape", "Landscape", "h-[18px] w-8"]] as const;
function New() {
  const router = useRouter();
  const { me, ask, refresh } = useMe();
  const form = useRef<HTMLFormElement>(null);
  const owner = me.kind === "owner";
  const [kind, setKind] = useState<"link" | "text">("link");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const wishes = <div><label className="label" htmlFor="instructions">Wishes (optional)</label><input id="instructions" name="instructions" maxLength={600} placeholder="Focus on the free plan. Friendly tone." className="field" /></div>;
  return (
    <form ref={form} className="card grid gap-6 p-5 md:p-7" onSubmit={async (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const s = (k: string) => String(f.get(k) ?? "").trim();
      setSending(true);
      setError("");
      try {
        const v = await api<Video>("/api/videos", "POST", { from: kind === "link" ? { kind, link: s("link") } : { kind, name: s("name"), address: s("address"), text: s("text") }, format: s("format"), duration: Number(s("duration")), voice: s("voice") || null, instructions: s("instructions") });
        router.push(`/videos/${v.id}`);
      } catch (x) {
        setSending(false);
        if (x instanceof ApiError && x.needEmail) ask("Add your email to make more videos", () => setTimeout(() => form.current?.requestSubmit(), 0));
        else setError((x as Error).message);
        void refresh().catch(() => {});
      }
    }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {owner ? <h1 className="text-2xl font-semibold tracking-tight">Make a promo video</h1> : <h2 className="text-xl font-semibold tracking-tight">Start here</h2>}
        <div role="group" aria-label="Start from" className="flex gap-1 rounded-xl bg-page p-1">
          {([["link", "From a link"], ["text", "From a description"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-lg px-3 py-1.5 font-medium ${kind === k ? "bg-card text-brand shadow-sm" : "text-muted"}`}>{t}</button>)}
        </div>
      </div>
      {kind === "link" ? (
        <div><label className="label" htmlFor="link">Website or public GitHub repository</label><input id="link" name="link" required maxLength={300} placeholder="yourwebsite.com" inputMode="url" autoCapitalize="off" autoCorrect="off" className="field text-lg" /></div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="name">Product name</label><input id="name" name="name" required maxLength={80} className="field" /></div>
          <div><label className="label" htmlFor="address">Web address or handle to show at the end</label><input id="address" name="address" required minLength={3} maxLength={60} className="field" /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="text">What it is, who it is for, what it does</label><textarea id="text" name="text" required minLength={40} maxLength={6000} rows={4} className="field" /><p className="hint mt-1">Only facts you write here are used. The AI may not add its own.</p></div>
        </div>
      )}
      <div className={`grid gap-6 sm:grid-cols-2 ${owner ? "xl:grid-cols-[1.25fr_1fr_1fr]" : ""}`}>
        <fieldset><legend className="label">Shape</legend><div className="grid grid-cols-3 gap-2">{SHAPES.map(([v, t, box], i) => <label key={v} className="pick"><input type="radio" name="format" value={v} defaultChecked={!i} /><span className="grid h-8 place-items-center"><span className={`rounded border-2 border-current ${box}`} /></span>{t}</label>)}</div></fieldset>
        <fieldset><legend className="label">Length in seconds</legend><div className="grid grid-cols-4 gap-2">{[15, 20, 30, 60].map((n) => <label key={n} className="pick h-[70px]"><input type="radio" name="duration" value={n} defaultChecked={n === 20} />{n}</label>)}</div></fieldset>
        <div><label className="label" htmlFor="voice">Voice</label><select id="voice" name="voice" defaultValue="navonixx" className="field">{(owner ? Object.entries(BRAND_VOICES).map(([k, v]) => [k, v.name]) : PUBLIC_VOICES).map(([k, name]) => <option key={k} value={k}>{name}</option>)}<option value="">No voice, music only</option></select></div>
        {!owner && wishes}
      </div>
      {owner && wishes}
      {error && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-bad">{error}</p>}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button className="btn btn-main min-h-12 px-7 text-lg" disabled={sending}>{sending ? "Starting…" : owner ? "Make video" : "Make my free video"}</button>
        {me.kind === "visitor" && me.left > 0 && <p className="hint max-w-xs">Free to make and watch without signing up. We ask for your email when you download it.</p>}
        {me.kind === "user" && <p className="hint">{me.left} of {count(me.max)} left this month</p>}
      </div>
      {!owner && <p className="hint">Use a website that is yours or that you may promote. AI writes the script, so read it before you post.</p>}
    </form>
  );
}
