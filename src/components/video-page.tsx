"use client";
import { ArrowDown, ArrowUp, Check, Copy, Download, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Scene, Storyboard } from "../engine/storyboard.ts";
import type { Video } from "../lib/videos.ts";
import { api, ApiError, useLive } from "./api.ts";
import { videos as count } from "./ask-email.tsx";
import { busy, Progress, RATIO } from "./home.tsx";
import { useMe } from "./me.tsx";

const KIND = { hook: "Title", laptop: "Website on a laptop", cards: "Cards", phone: "Website on a phone", outro: "Ending" };

export function VideoPage({ id }: { id: string }) {
  const router = useRouter();
  const { me, ask, refresh } = useMe();
  const { data: v, setData, error, load } = useLive<Video>(`/api/videos/${id}`, busy);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState(false);
  if (!v) return error ? <p role="alert" className="text-bad">{error} <Link href="/" className="underline">Back to your videos</Link></p> : <p className="text-muted">Loading…</p>;
  const again = async (board?: Storyboard) => {
    setProblem("");
    try { setData(await api<Video>(`/api/videos/${id}`, "POST", board ? { board } : {})); window.scrollTo({ top: 0 }); void load(); } catch (e) { if (e instanceof ApiError && e.needEmail) ask("Add your email to go on", () => void again(board)); else setProblem((e as Error).message); }
  };
  /** Files are for people who gave an email; watching here is free for everyone. */
  const get = (f: string) => (e: React.MouseEvent) => { if (me.kind !== "visitor") return; e.preventDefault(); ask("Where should we send your download code?", () => { window.location.assign(`${src(f)}&download`); }); };
  const src = (f: string) => `/api/videos/${id}/${f}?v=${v.version}`;
  const post = v.caption ? `${v.caption}\n\n${v.hashtags?.join(" ") ?? ""}` : "";
  const wide = v.request.format === "landscape";
  return (
    <div className="grid gap-8">
      <div><Link href="/" className="text-muted hover:text-ink">{me.kind === "owner" ? "Videos" : "Make another video"}</Link><h1 className="mt-1 text-2xl font-semibold tracking-tight">{v.board?.title ?? "New video"}</h1></div>
      {(problem || error) && <p role="alert" className="rounded-xl bg-bad-soft p-3 text-bad">{problem || error}</p>}
      <div className={`grid items-start gap-8 ${wide ? "" : "lg:grid-cols-[340px_minmax(0,1fr)]"}`}>
        <div className={wide ? "max-w-3xl" : "mx-auto w-full max-w-[340px]"}>
          {busy(v) ? <div className={`card grid place-items-center p-6 ${RATIO[v.request.format]}`}><div className="w-full max-w-sm"><Progress v={v} /><p className="hint mt-3">This takes about two minutes. You can close the page and come back in this browser.</p></div></div>
            : v.version > 0 ? <video key={v.version} controls controlsList={me.kind === "visitor" ? "nodownload" : undefined} playsInline preload="metadata" poster={src("thumbnail.jpg")} src={src("video.mp4")} className={`w-full rounded-2xl bg-black ${RATIO[v.request.format]}`} /> : null}
        </div>
        <div className="grid gap-6">
          {v.status === "Failed" && <div className="rounded-2xl bg-bad-soft p-5"><p className="font-medium text-bad">{v.error}</p><button type="button" className="btn mt-4" onClick={() => again()}>Try again</button></div>}
          {v.status === "Ready" && (
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-main" href={`${src("video.mp4")}&download`} onClick={get("video.mp4")}><Download size={18} aria-hidden />Download video</a>
              {v.subtitles && <a className="btn" href={`${src("subtitles.srt")}&download`} onClick={get("subtitles.srt")}>Subtitles</a>}
              <a className="btn" href={`${src("thumbnail.jpg")}&download`} onClick={get("thumbnail.jpg")}>Thumbnail</a>
            </div>
          )}
          {post && <section className="card p-5"><div className="mb-2 flex items-center justify-between gap-3"><h2 className="font-semibold">Text for your post</h2><button type="button" className="btn" onClick={async () => { await navigator.clipboard.writeText(post); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>{copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{copied ? "Copied" : "Copy"}</button></div><p className="whitespace-pre-line">{post}</p></section>}
          {v.status === "Ready" && <p className="hint">Read the text once before you post: the AI checks its claims against your source, but it can miss something.</p>}
        </div>
      </div>
      {v.status === "Ready" && me.kind === "user" && !me.newsletter && (
        <section className="card flex flex-wrap items-center justify-between gap-4 bg-brand-soft p-5">
          <p className="max-w-xl"><b className="font-semibold">Subscribe and get {count(me.offer.subscriber)} a month</b> instead of {me.offer.email}. New free tools, tips and our own offers by email, now and then. Unsubscribe any time.</p>
          <button type="button" className="btn btn-main" onClick={async () => { try { await api("/api/subscribe", "POST", {}); await refresh(); } catch (e) { setProblem((e as Error).message); } }}>Subscribe</button>
        </section>
      )}
      {v.status === "Ready" && me.kind !== "owner" && (
        <section className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <p className="max-w-xl"><b className="font-semibold">Is your website ready for the visitors this video brings?</b> Our free audit shows what to fix, right away.</p>
          <a className="btn" href="https://www.navonixx.com/free-website-audit" target="_blank">Check my website</a>
        </section>
      )}
      {v.board && !busy(v) && <Editor key={`${v.version}-${v.updatedAt}`} board={v.board} onMake={again} />}
      {!busy(v) && <div className="flex items-center gap-3 border-t border-line pt-6">{sure ? <><span>Delete this video for good?</span><button type="button" className="btn text-bad" onClick={async () => { try { await api(`/api/videos/${id}`, "DELETE"); router.push("/"); } catch (e) { setProblem((e as Error).message); } }}>Delete</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep</button></> : <button type="button" className="btn text-bad" onClick={() => setSure(true)}><Trash2 size={16} aria-hidden />Delete video</button>}</div>}
    </div>
  );
}

function Editor({ board: first, onMake }: { board: Storyboard; onMake: (b: Storyboard) => Promise<void> }) {
  const [b, setB] = useState(first);
  const [sending, setSending] = useState(false);
  const changed = JSON.stringify(b) !== JSON.stringify(first);
  const set = (i: number, x: Partial<Scene>) => setB({ ...b, scenes: b.scenes.map((s, k) => (k === i ? ({ ...s, ...x } as Scene) : s)) });
  const move = (i: number, by: number) => { const s = [...b.scenes]; [s[i], s[i + by]] = [s[i + by], s[i]]; setB({ ...b, scenes: s }); };
  const text = (i: number, key: string, label: string, max: number, value = "") => <div><label className="label" htmlFor={`${i}-${key}`}>{label}</label><input id={`${i}-${key}`} className="field" maxLength={max} value={value} onChange={(e) => set(i, { [key]: e.target.value || (key === "kicker" || key === "body" ? undefined : "") } as Partial<Scene>)} /></div>;
  return (
    <section aria-labelledby="edit" className="grid gap-4">
      <div><h2 id="edit" className="text-xl font-semibold tracking-tight">Change the video</h2><p className="hint mt-1">Edit the text, order or colours, then make it again. This takes one to two minutes.</p></div>
      <ol className="grid gap-4">
        {b.scenes.map((s, i) => (
          <li key={i} className="card p-5">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="font-semibold">{i + 1}. {KIND[s.kind]}</h3>
              <div className="flex gap-1">
                <button type="button" className="btn px-3" aria-label={`Move scene ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16} aria-hidden /></button>
                <button type="button" className="btn px-3" aria-label={`Move scene ${i + 1} down`} disabled={i === b.scenes.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} aria-hidden /></button>
                <button type="button" className="btn px-3" aria-label={`Remove scene ${i + 1}`} disabled={b.scenes.length <= 2} onClick={() => setB({ ...b, scenes: b.scenes.filter((_, k) => k !== i) })}><Trash2 size={16} aria-hidden /></button>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              {text(i, "headline", "Headline", s.kind === "hook" ? 70 : 60, s.headline)}
              {s.kind === "hook" && text(i, "kicker", "Small line above", 40, s.kicker)}
              {s.kind === "phone" && text(i, "body", "Line below", 110, s.body)}
              {s.kind === "outro" && <>{text(i, "button", "Button", 28, s.button)}{text(i, "address", "Address", 60, s.address)}</>}
              {s.kind === "cards" && <div><label className="label" htmlFor={`${i}-items`}>Cards, one per line (2 to 6)</label><textarea id={`${i}-items`} className="field" rows={Math.max(3, s.items.length)} value={s.items.join("\n")} onChange={(e) => set(i, { items: e.target.value.split("\n") })} onBlur={() => set(i, { items: s.items.map((x) => x.trim()).filter(Boolean) })} /></div>}
              {b.voice && <div className="md:col-span-2"><label className="label" htmlFor={`${i}-say`}>What the voice says</label><textarea id={`${i}-say`} className="field" rows={2} maxLength={400} value={s.narration} onChange={(e) => set(i, { narration: e.target.value })} /></div>}
            </div>
          </li>
        ))}
      </ol>
      <div className="card grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-5">
        {(["background", "text", "accent"] as const).map((k) => <div key={k}><label className="label capitalize" htmlFor={k}>{k}</label><input id={k} type="color" className="h-11 w-full rounded-xl border border-line bg-card p-1" value={b.colors[k]} onChange={(e) => setB({ ...b, colors: { ...b.colors, [k]: e.target.value } })} /></div>)}
        <div><label className="label" htmlFor="music">Music</label><select id="music" className="field" value={b.music} onChange={(e) => setB({ ...b, music: e.target.value as Storyboard["music"] })}><option value="soft">Soft</option><option value="medium">Louder</option><option value="none">None</option></select></div>
        <label className="flex items-center gap-2 self-end pb-2.5 font-medium"><input type="checkbox" className="size-5 accent-brand" checked={b.subtitles} onChange={(e) => setB({ ...b, subtitles: e.target.checked })} />Subtitles</label>
      </div>
      <div className="flex flex-wrap items-center gap-3"><button type="button" className="btn btn-main min-h-12 px-7" disabled={!changed || sending} onClick={async () => { setSending(true); await onMake(b); setSending(false); }}>{sending ? "Starting…" : "Make it again"}</button>{changed && <button type="button" className="btn" onClick={() => setB(first)}>Undo changes</button>}</div>
    </section>
  );
}
