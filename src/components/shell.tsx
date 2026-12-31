"use client";
import { Clapperboard, Gauge, LogOut, Users } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import mark from "../app/mark.webp";
import type { Me } from "../lib/me.ts";
import { PRIVACY } from "./ask-email.tsx";
import { MeProvider, useMe } from "./me.tsx";

const NAV = [{ href: "/", label: "Videos", icon: Clapperboard }, { href: "/people", label: "People", icon: Users }, { href: "/usage", label: "Usage", icon: Gauge }];
const signOut = async () => { await fetch("/api/login", { method: "DELETE" }); window.location.assign("/"); };

export function Shell({ first, children }: { first: Me; children: React.ReactNode }) {
  return <MeProvider first={first}>{first.kind === "owner" ? <OwnerShell>{children}</OwnerShell> : <PublicShell>{children}</PublicShell>}</MeProvider>;
}

function PublicShell({ children }: { children: React.ReactNode }) {
  const { me, ask } = useMe();
  useEffect(() => {
    // Where the visitor came from: ?from=... in our own links, else the website that linked here.
    let from = new URLSearchParams(location.search).get("from") ?? "";
    try { from ||= new URL(document.referrer).hostname; } catch { /* no referrer */ }
    if (from !== location.hostname) void fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from }), keepalive: true }).catch(() => {});
  }, []);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 md:px-8">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight"><Image src={mark} alt="" width={36} height={36} unoptimized className="rounded-full" />NavoNixx <span className="text-brand max-sm:sr-only">Promo Video Maker</span></Link>
        {me.kind === "user" ? <div className="flex min-w-0 items-center gap-3"><span className="truncate text-muted max-sm:hidden">{me.email}</span><button type="button" className="btn" onClick={signOut}>Sign out</button></div> : <button type="button" className="btn" onClick={() => ask("Sign in with your email")}>Sign in</button>}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-4 md:px-8">{children}</main>
      <footer className="border-t border-line"><div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-muted md:px-8"><a href="https://www.navonixx.com" className="hover:text-ink">navonixx.com</a><a href="https://www.navonixx.com/free-website-audit" className="hover:text-ink">Free website audit</a><a href="https://www.navonixx.com/free-tools" className="hover:text-ink">Free tools</a><a href={PRIVACY} className="hover:text-ink">Privacy</a><a href="https://www.navonixx.com/contact" className="hover:text-ink">Contact</a></div></footer>
    </div>
  );
}

function OwnerShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="flex items-center gap-1 border-line bg-card px-4 py-3 max-md:border-b md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:border-r md:p-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold leading-tight tracking-tight md:mb-6 md:px-2 md:pt-1">
          <Image src={mark} alt="" width={34} height={34} unoptimized className="rounded-full" /><span className="max-md:sr-only">Navonixx<br /> <span className="text-brand">Video Studio</span></span>
        </Link>
        <nav aria-label="Main" className="flex gap-1 max-md:ml-auto md:grid">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = href === "/" ? path === "/" || path.startsWith("/videos/") : path === href;
            return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 font-medium md:px-3 ${on ? "bg-brand-soft text-brand" : "text-muted hover:text-ink"}`}><Icon size={18} aria-hidden className="max-sm:hidden" />{label}</Link>;
          })}
        </nav>
        <button type="button" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-muted hover:text-ink md:mt-auto" onClick={signOut}><LogOut size={18} aria-hidden /><span className="max-md:sr-only">Sign out</span></button>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 md:px-8 md:pt-9">{children}</main>
    </div>
  );
}
