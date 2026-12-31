"use client";
import Image from "next/image";
import { useState } from "react";
import mark from "../app/mark.webp";

export function LoginForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form className="card grid w-full max-w-sm gap-5 p-7" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const password = new FormData(e.currentTarget).get("password");
        const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }).catch(() => null);
        if (r?.ok) return window.location.assign("/");
        setError(r ? (await r.json().catch(() => null))?.error ?? "Something went wrong" : "Can't reach the server");
        setBusy(false);
      }}>
        <div className="flex items-center gap-3">
          <Image src={mark} alt="" width={44} height={44} unoptimized className="rounded-full" />
          <h1 className="text-xl font-semibold tracking-tight">Navonixx AI Video Studio</h1>
        </div>
        <input type="text" name="username" value="admin" autoComplete="username" readOnly hidden />
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus className="field" />
        </div>
        {error && <p role="alert" className="text-bad">{error}</p>}
        <button className="btn btn-main" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
