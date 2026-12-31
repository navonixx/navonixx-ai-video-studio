import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import puppeteer, { type Page } from "puppeteer-core";
import { need, UserError } from "./errors.ts";
import { guardedProxy } from "./net.ts";

export type SiteFacts = {
  url: string; title: string; description: string; headings: string[]; actions: string[]; text: string;
  colors: { background: string; text: string; accent: string | null }; fonts: string[];
  /** Bytes the site sent us. */
  downloaded: number;
};

export function publicUrl(raw: string) {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new UserError("That isn't a valid website address"); }
  need(["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.port, "Use a plain website address, for example https://example.com");
  need(url.hostname.includes("."), "Use a public website address");
  return url;
}

/** Opens the site as a visitor sees it. What comes back is untrusted text plus two pictures; nothing from it is ever run again. */
export async function captureSite(raw: string, dir: string): Promise<SiteFacts> {
  const url = publicUrl(raw);
  const proxy = await guardedProxy();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-site-"));
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH, headless: true, userDataDir: profile, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: os.tmpdir(), TMP: os.tmpdir(), HOME: profile },
    // "<-loopback>" sends even localhost through the proxy, which refuses it.
    args: [`--proxy-server=${proxy.url}`, "--proxy-bypass-list=<-loopback>", "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--mute-audio", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling", "--no-first-run", "--disable-extensions"],
  });
  const kill = setTimeout(() => void browser.close(), 75_000);
  try {
    const open = async (width: number, height: number, scale: number, mobile: boolean) => {
      // A context of its own: two visits never share cookies or a connection.
      const page = await (await browser.createBrowserContext()).newPage();
      const cdp = await page.createCDPSession();
      await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" });
      // Films and sound aren't needed for a still picture and would use up the download limit.
      await page.setCacheEnabled(false);
      await page.setRequestInterception(true);
      page.on("request", (q) => void (q.resourceType() === "media" ? q.abort() : q.continue()).catch(() => {}));
      page.on("dialog", (d) => void d.dismiss().catch(() => {}));
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile });
      // Some sites never finish loading (a video, a chat widget), so "load" is waited for only a while.
      const loaded = page.waitForFunction(() => document.readyState === "complete", { timeout: 15_000 }).catch(() => {});
      const r = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch((e: Error) => { if (process.env.DEBUG) console.error("[site]", e.message, proxy.refused); return null; });
      need(!proxy.refused.includes(`${url.hostname}:${url.protocol === "http:" ? 80 : 443}`) && !proxy.refused.includes(url.hostname) && !proxy.refused.includes(url.host), "That address isn't a public website");
      need(r, proxy.full ? "The website is too heavy to open" : "The website didn't answer");
      need(r.ok(), `The website answered with an error (${r.status()})`);
      await loaded;
      // Many pages only show a section after it was scrolled to.
      await page.evaluate(async () => {
        const end = Math.min(document.documentElement.scrollHeight, 9000);
        for (let y = 0; y < end; y += 500) { scrollTo(0, y); await new Promise((f) => setTimeout(f, 90)); }
        scrollTo(0, 0);
        await new Promise((f) => setTimeout(f, 700));
      });
      return page;
    };
    // An empty page without network, only for looking at our own pictures.
    const desk = await (await browser.createBrowserContext()).newPage();
    /** How much of a picture is one flat colour from edge to edge, the longest such stretch, and the colour seen most. */
    const look = (jpeg: Uint8Array) => desk.evaluate(async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
      const w = 72;
      const h = Math.max(1, Math.round((img.height / img.width) * w));
      const ctx = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      const { data: px } = ctx.getImageData(0, 0, w, h);
      let flat = 0, run = 0, longest = 0;
      const seen = new Map<number, [number, number, number, number]>();
      for (let y = 0; y < h; y++) {
        const low = [255, 255, 255], high = [0, 0, 0];
        for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4;
          for (let c = 0; c < 3; c++) { low[c] = Math.min(low[c], px[k + c]); high[c] = Math.max(high[c], px[k + c]); }
          const key = ((px[k] + 8) >> 4 << 10) | ((px[k + 1] + 8) >> 4 << 5) | (px[k + 2] + 8) >> 4;
          const t = seen.get(key) ?? [0, 0, 0, 0];
          t[0]++; t[1] += px[k]; t[2] += px[k + 1]; t[3] += px[k + 2];
          seen.set(key, t);
        }
        if (Math.max(...high.map((v, c) => v - low[c])) < 14) { flat++; longest = Math.max(longest, ++run); } else run = 0;
      }
      // The same picture on 12 x 8 squares, to compare two screens.
      const small = Object.assign(document.createElement("canvas"), { width: 12, height: 8 }).getContext("2d")!;
      small.drawImage(ctx.canvas, 0, 0, 12, 8);
      const tiny = [...small.getImageData(0, 0, 12, 8).data].filter((_, i) => i % 4 !== 3);
      const top = [...seen.values()].sort((a, b) => b[0] - a[0])[0];
      return { tiny, flat: flat / h, longest: (longest / w) * img.width, share: top[0] / (w * h), color: `#${top.slice(1).map((v) => Math.round(v / top[0]).toString(16).padStart(2, "0")).join("")}` };
    }, Buffer.from(jpeg).toString("base64"));
    const stack = (views: Uint8Array[]) => desk.evaluate(async (list) => {
      const images = await Promise.all(list.map(async (d) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${d}`)).blob())));
      const canvas = Object.assign(document.createElement("canvas"), { width: images[0].width, height: images.reduce((n, i) => n + i.height, 0) });
      let y = 0;
      for (const i of images) { canvas.getContext("2d")!.drawImage(i, 0, y); y += i.height; }
      return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    }, views.map((v) => Buffer.from(v).toString("base64")));
    const shot = async (page: Page, name: string, width: number, max: number) => {
      const view = page.viewport()!;
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      let picture: Uint8Array = await page.screenshot({ type: "jpeg", quality: 90, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(full, max) } });
      let seen = await look(picture);
      // Pages that play while you scroll look empty in one long picture. Then: scroll like a visitor and keep the screens that show something.
      if (full > view.height * 1.5 && seen.longest > view.height * view.deviceScaleFactor! * 0.55) {
        const step = Math.max(view.height, (full - view.height) / 9);
        const views: Uint8Array[] = [];
        let before: number[] = [];
        for (let y = 0; y <= full - view.height + 1 && views.length < Math.floor(max / view.height); y += step) {
          await page.evaluate(async (to) => {
            scrollTo({ top: to, behavior: "instant" });
            await new Promise((f) => setTimeout(f, 650));
            // A menu that stays on top belongs in the first screen only.
            if (to > 0) for (const e of document.querySelectorAll<HTMLElement>("header,nav,[class*=header],[class*=nav]")) { const st = getComputedStyle(e); if ((st.position === "fixed" || st.position === "sticky") && e.offsetHeight < 200) e.style.visibility = "hidden"; }
          }, Math.round(y));
          const v = await page.screenshot({ type: "jpeg", quality: 92, captureBeyondViewport: false });
          const l = await look(v);
          const differs = before.length ? l.tiny.reduce((n, c, i) => n + Math.abs(c - before[i]), 0) / l.tiny.length : 255;
          if (views.length && (l.flat > 0.5 || differs < 9)) continue;
          views.push(v);
          before = l.tiny;
        }
        picture = Buffer.from(await stack(views), "base64");
        seen = await look(picture);
      }
      fs.writeFileSync(path.join(dir, name), picture);
      return seen;
    };
    const phone = open(390, 844, 2, true).then((p) => shot(p, "phone.jpeg", 390, 2400));
    phone.catch(() => {}); // awaited below; the desktop visit may fail first
    const page = await open(1440, 900, 1.25, false);
    const facts = await page.evaluate(() => {
      const tidy = (s: string | null | undefined, n: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
      const seen = (e: Element) => { const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4 && getComputedStyle(e).visibility !== "hidden"; };
      const list = (q: string, n: number, len: number) => [...new Set([...document.querySelectorAll<HTMLElement>(q)].filter(seen).map((e) => tidy(e.innerText, len)).filter((t) => t.length > 2))].slice(0, n);
      const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
      const rgb = (c: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = "#0000"; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
      const hex = (c: string) => `#${rgb(c).slice(0, 3).map((x) => x.toString(16).padStart(2, "0")).join("")}`;
      const solid = (c: string) => rgb(c)[3] > 200;
      const count: Record<string, number> = {};
      for (const e of [...document.querySelectorAll("a,button,[class*=btn],[class*=button]")].filter(seen).slice(0, 300)) {
        const s = getComputedStyle(e);
        for (const c of [s.backgroundColor, s.color]) {
          const [r, g, b] = rgb(c);
          if (solid(c) && Math.max(r, g, b) - Math.min(r, g, b) > 70) count[hex(c)] = (count[hex(c)] ?? 0) + (c === s.backgroundColor ? 5 : 1);
        }
      }
      // No coloured button: the colour used to stress words, for example gold on black.
      if (!Object.keys(count).length) for (const e of [...document.querySelectorAll("h1,h2,h3,em,strong,span,small,p")].filter(seen).slice(0, 600)) {
        const c = getComputedStyle(e).color;
        const [r, g, b] = rgb(c);
        if (solid(c) && Math.max(r, g, b) - Math.min(r, g, b) > 70) count[hex(c)] = (count[hex(c)] ?? 0) + 1;
      }
      // What a visitor sees behind the first screen: often a wrapper's colour, not the one set on <body>.
      const votes: Record<string, number> = {};
      for (let x = 0.05; x < 1; x += 0.15) for (let y = 0.15; y < 1; y += 0.14) {
        const c = document.elementsFromPoint(innerWidth * x, innerHeight * y).map((e) => getComputedStyle(e).backgroundColor).find(solid) ?? "#ffffff";
        votes[hex(c)] = (votes[hex(c)] ?? 0) + 1;
      }
      const back = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
      const title = [...document.querySelectorAll("h1,h2")].find(seen) ?? document.body;
      return {
        title: tidy(document.title, 160), description: tidy(document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content, 400),
        headings: list("h1,h2,h3", 24, 120), actions: list("a[class*=btn],a[class*=button],button", 12, 40), text: tidy(document.body.innerText, 6000),
        colors: { background: hex(back), text: hex(getComputedStyle(title).color), accent: Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null },
        fonts: [...new Set(["h1", "body"].map((q) => document.querySelector(q)).filter((e) => e !== null).map((e) => tidy(getComputedStyle(e).fontFamily, 80)))],
      };
    });
    const seen = await shot(page, "desktop.jpeg", 1440, 4200);
    await phone;
    // A colour that really covers much of the page says more than the styles, which can hide behind pictures.
    if (seen.share > 0.2) facts.colors.background = seen.color;
    return { url: url.href, ...facts, downloaded: proxy.bytes };
  } finally {
    clearTimeout(kill);
    await browser.close().catch(() => {});
    proxy.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
