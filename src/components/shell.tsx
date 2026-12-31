"use client";
import { Clapperboard, Gauge, LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import mark from "../app/mark.webp";

const NAV = [{ href: "/", label: "Videos", icon: Clapperboard }, { href: "/usage", label: "Usage", icon: Gauge }];
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="flex items-center gap-1 border-line bg-card px-4 py-3 max-md:border-b md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:border-r md:p-4">
        <Link href="/" className="flex items-center gap-2.5 font-semibold leading-tight tracking-tight md:mb-6 md:px-2 md:pt-1">
          <Image src={mark} alt="" width={34} height={34} unoptimized className="rounded-full" /><span className="max-sm:sr-only">Navonixx<br className="max-md:hidden" /> <span className="text-brand">Video Studio</span></span>
        </Link>
        <nav aria-label="Main" className="flex gap-1 max-md:ml-auto md:grid">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = href === "/" ? path === "/" || path.startsWith("/videos/") : path === href;
            return <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-medium ${on ? "bg-brand-soft text-brand" : "text-muted hover:text-ink"}`}><Icon size={18} aria-hidden />{label}</Link>;
          })}
        </nav>
        <button type="button" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-muted hover:text-ink md:mt-auto" onClick={async () => { await fetch("/api/login", { method: "DELETE" }); window.location.assign("/login"); }}><LogOut size={18} aria-hidden /><span className="max-md:sr-only">Sign out</span></button>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 md:px-8 md:pt-9">{children}</main>
    </div>
  );
}
