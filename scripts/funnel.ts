/**
 * Walks through the whole visitor funnel in a real browser, with a real video, on a local copy.
 * A stand-in for navonixx.com receives the code, so no email is sent.
 *   node --env-file=.env.local scripts/funnel.ts <address> <folder for screenshots>
 * Start the app with SITE_URL=http://127.0.0.1:3399 and STUDIO_LOCAL=1.
 */
import http from "node:http";
import path from "node:path";
import puppeteer from "puppeteer-core";

const [base, out] = process.argv.slice(2);
const inbox: { type: string; email: string; code?: string }[] = [];
const site = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { inbox.push(JSON.parse(b)); r.end("{}"); }); }).listen(3399, "127.0.0.1");
const t0 = Date.now();
const log = (...x: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...x);
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await b.newPage();
  p.on("pageerror", (e) => log("page error:", String(e)));
  p.on("console", (m) => { if (m.type() === "error" && !/403|400/.test(m.text())) log("console:", m.text()); });
  await p.setViewport({ width: 1280, height: 900 });
  const shot = async (n: string, full = true) => { await pause(700); await p.screenshot({ path: path.join(out, `f-${n}.png`) as `${string}.png`, fullPage: full }); };
  const click = (text: string) => p.evaluate((t) => { const e = [...document.querySelectorAll<HTMLElement>("dialog[open] button, dialog[open] a, main button, main a, header button")].find((x) => x.textContent!.trim().startsWith(t)); if (!e) throw new Error(`no "${t}"`); e.click(); }, text);
  const sideways = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.goto(`${base}/?from=navonixx.com`, { waitUntil: "load" });
  await shot("landing");
  await p.setViewport({ width: 390, height: 844 });
  await shot("landing-phone");
  log("sideways scroll on phone:", await sideways());
  await p.setViewport({ width: 1280, height: 900 });
  await p.type("#link", "navonixx.com");
  await p.click("input[name=duration][value='15']");
  await click("Make my free video");
  await p.waitForFunction(() => location.pathname.startsWith("/videos/"), { timeout: 60_000 });
  const id = new URL(p.url()).pathname.split("/").pop()!;
  const wait = async () => { for (;;) { const v = await p.evaluate(async (i) => (await fetch(`/api/videos/${i}`)).json(), id); if (v.status === "Ready" || v.status === "Failed") return v; if (Date.now() - t0 > 400_000) throw new Error("took too long"); await pause(2000); } };
  const v = await wait();
  log("first video without an email:", v.status, v.error ?? "", "| costs hidden:", v.usd === 0 && v.owner === "");
  await pause(3500);
  await shot("ready");
  log("download by address without an email:", await p.evaluate(async (i) => { const r = await fetch(`/api/videos/${i}/video.mp4?download`); return `${r.status} ${(await r.json()).error}`; }, id));
  const second = await p.evaluate(async () => { const r = await fetch("/api/videos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: { kind: "link", link: "navonixx.com" }, format: "square", duration: 15, voice: null }) }); return `${r.status} ${(await r.json()).error}`; });
  log("second video without an email:", second);
  await click("Download video");
  await p.waitForSelector("dialog[open]");
  await shot("ask", false);
  await p.type("#ask-name", "Test Person");
  await p.type("#ask-email", "test.person@example.org");
  await p.click("dialog input[name=newsletter]");
  await click("Email me a code");
  await p.waitForSelector("#ask-code", { timeout: 15_000 });
  await shot("code", false);
  await p.setViewport({ width: 390, height: 844 });
  await shot("code-phone", false);
  await p.setViewport({ width: 1280, height: 900 });
  await p.type("#ask-code", inbox.at(-1)!.code!);
  const dl = p.waitForResponse((r) => r.url().includes("video.mp4") && r.url().includes("download"), { timeout: 20_000 }).then((r) => `${r.status()} ${r.headers()["content-disposition"] ?? "(link to storage)"}`, () => "none");
  await click("Continue");
  log("download starts by itself after the code:", await dl);
  await pause(1500);
  log("messages to the website:", inbox.map((m) => m.type).join(", "));
  await p.goto(base, { waitUntil: "load" });
  await pause(1500);
  await shot("home-user");
  log("me:", JSON.stringify(await p.evaluate(async () => (await fetch("/api/me")).json())));
  for (const path of ["/people", "/usage"]) { await p.goto(base + path); log(path, "for a visitor leads to", new URL(p.url()).pathname); }
  log("owner data for a visitor:", await p.evaluate(async () => (await fetch("/api/admin")).status));
  await p.type("#password", process.env.STUDIO_ADMIN_PASSWORD!);
  await Promise.all([p.waitForNavigation({ waitUntil: "load" }), p.click("button.btn-main")]);
  await p.goto(`${base}/people`, { waitUntil: "load" });
  await pause(1500);
  await shot("people");
  await p.setViewport({ width: 390, height: 844 });
  await shot("people-phone");
  log("sideways scroll on phone, people:", await sideways());
} finally {
  await b.close();
  site.close();
}
