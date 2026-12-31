"use client";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Me } from "../lib/me.ts";
import { api } from "./api.ts";

export const PRIVACY = "https://www.navonixx.com/privacy";
export const videos = (n: number) => `${n} free video${n === 1 ? "" : "s"}`;

/** Name, email and the choice to subscribe; then the code from the email. */
export function AskEmail({ reason, offer, onClose, onDone }: { reason: string; offer: Me["offer"]; onClose: () => void; onDone: () => Promise<void> }) {
  const box = useRef<HTMLDialogElement>(null);
  const [sent, setSent] = useState<{ name: string; email: string; newsletter: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => { const d = box.current; if (d && !d.open) d.showModal(); }, []);
  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(""); setNote(""); try { await fn(); } catch (e) { setError((e as Error).message); } setBusy(false); };
  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="ask-title" className="m-auto w-[min(440px,calc(100vw-32px))] rounded-3xl border border-line bg-card p-0 text-ink backdrop:bg-black/50">
      <div className="grid gap-5 p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <h2 id="ask-title" className="text-xl font-semibold tracking-tight">{sent ? "Enter the code from your email" : reason}</h2>
          <button type="button" aria-label="Close" className="-mr-2 -mt-1 rounded-lg p-2 text-muted hover:text-ink" onClick={() => box.current?.close()}><X size={20} aria-hidden /></button>
        </div>
        {!sent ? (
          <form key="email" className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const d = { name: String(f.get("name")).trim(), email: String(f.get("email")).trim(), newsletter: f.get("newsletter") === "on" };
            void run(async () => { await api("/api/signin", "POST", d); setSent(d); });
          }}>
            <div><label className="label" htmlFor="ask-name">Name</label><input id="ask-name" name="name" required maxLength={60} autoComplete="name" className="field" /></div>
            <div><label className="label" htmlFor="ask-email">Email</label><input id="ask-email" name="email" type="email" required maxLength={200} autoComplete="email" className="field" /></div>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-brand-soft p-4 has-[:checked]:border-brand">
              <input type="checkbox" name="newsletter" className="mt-0.5 size-5 shrink-0 accent-brand" />
              <span><b className="font-semibold">Subscribe and get {videos(offer.subscriber)} a month</b> instead of {offer.email}. We email you new free tools, tips and our own offers now and then. Unsubscribe any time.</span>
            </label>
            {error && <p role="alert" className="text-bad">{error}</p>}
            <button className="btn btn-main min-h-12" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
            <p className="hint">No password needed. See our <a href={PRIVACY} target="_blank" className="underline">privacy policy</a>.</p>
          </form>
        ) : (
          <form key="code" className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const code = new FormData(e.currentTarget).get("code");
            void run(async () => { await api("/api/signin", "PUT", { email: sent.email, code }); await onDone(); });
          }}>
            <p>We sent 6 digits to <b className="break-all font-semibold">{sent.email}</b>. They work for 15 minutes.</p>
            <div><label className="label" htmlFor="ask-code">Code</label><input id="ask-code" name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} className="field text-center text-2xl font-semibold tracking-[.3em]" /></div>
            {error && <p role="alert" className="text-bad">{error}</p>}
            {note && <p role="status" className="text-good">{note}</p>}
            <button className="btn btn-main min-h-12" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
            <div className="flex flex-wrap justify-between gap-2 text-[15px]">
              <button type="button" className="underline" disabled={busy} onClick={() => run(async () => { await api("/api/signin", "POST", sent); setNote("A new code is on its way."); })}>Send a new code</button>
              <button type="button" className="underline" onClick={() => { setSent(null); setError(""); }}>Change the email</button>
            </div>
            <p className="hint">Nothing there? Look in your spam folder.</p>
          </form>
        )}
      </div>
    </dialog>
  );
}
