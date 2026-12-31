"use client";
import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Made with this tool from our own concept websites (fictional brands on navonixx.com). */
const DEMOS = [
  { id: "axent", name: "Headphones", shape: "aspect-[9/16]" },
  { id: "aurevant", name: "Watches", shape: "aspect-[9/16]" },
  { id: "ember-bun", name: "Burger restaurant", shape: "aspect-[9/16]" },
  { id: "velmora", name: "Skin care", shape: "aspect-[9/16]" },
  { id: "forge", name: "Gym", shape: "aspect-[9/16]" },
] as const;
const WIDE = { id: "clarityos", name: "Software, in landscape", shape: "aspect-video" };

/** One video at a time has sound. */
export function Demos() {
  const [loud, setLoud] = useState("");
  const card = (d: { id: string; name: string; shape: string }) => <Demo key={d.id} {...d} loud={loud === d.id} onLoud={() => setLoud(loud === d.id ? "" : d.id)} />;
  return (
    <section aria-labelledby="demos" className="grid gap-6">
      <div><h2 id="demos" className="text-3xl font-semibold tracking-tight">Made with this tool</h2><p className="mt-2 max-w-xl text-lg text-muted">Every video below was made from a website link. The brands are our own concept sites.</p></div>
      <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0">{DEMOS.map(card)}</ul>
      <ul className="mx-auto w-full max-w-3xl">{card(WIDE)}</ul>
    </section>
  );
}

function Demo({ id, name, shape, loud, onLoud }: { id: string; name: string; shape: string; loud: boolean; onLoud: () => void }) {
  const film = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = film.current;
    if (!v || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) void v.play().catch(() => {}); else v.pause(); }, { threshold: 0.4 });
    seen.observe(v);
    return () => seen.disconnect();
  }, []);
  useEffect(() => {
    const v = film.current;
    if (!v) return;
    v.muted = !loud;
    if (loud) { v.currentTime = 0; void v.play().catch(() => {}); }
  }, [loud]);
  return (
    <li className={shape === "aspect-video" ? "" : "w-[62vw] max-w-[250px] shrink-0 snap-center md:w-auto"}>
      <button type="button" onClick={onLoud} aria-pressed={loud} aria-label={`${loud ? "Mute" : "Play with sound"}: ${name}`} className="relative block w-full overflow-hidden rounded-2xl bg-black shadow-lg">
        <video ref={film} src={`/demos/${id}.mp4`} poster={`/demos/${id}.jpg`} muted loop playsInline preload="none" className={`w-full ${shape}`} />
        <span className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full bg-black/65 text-white">{loud ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}</span>
      </button>
      <p className="mt-2.5 text-center font-medium">{name}</p>
    </li>
  );
}
