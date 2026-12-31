/** Uses the running app the way a person does. node --env-file=.env.local scripts/try.ts <address> <folder for screenshots> */
import path from "node:path";
import puppeteer from "puppeteer-core";

const [base, out] = process.argv.slice(2);
const t0 = Date.now();
const log = (...x: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...x);
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true });
try {
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 900 });
  p.on("console", (m) => { if (m.type() === "error") log("console:", m.text()); });
  p.on("pageerror", (e) => log("page error:", String(e)));
  const shot = (n: string) => p.screenshot({ path: path.join(out, `${n}.png`) as `${string}.png`, fullPage: true });
  const noCookie = await fetch(`${base}/api/videos`);
  log("API without sign-in:", noCookie.status);
  await p.goto(base, { waitUntil: "networkidle0" });
  log("signed-out visitor lands on", new URL(p.url()).pathname);
  await shot("login");
  const type = async (sel: string, text: string) => { await p.click(sel, { count: 3 }); await p.type(sel, text); };
  await type("#password", "wrong-password-1");
  await p.click("button.btn-main");
  await p.waitForSelector("[role=alert]");
  log("wrong password:", await p.$eval("[role=alert]", (e) => e.textContent));
  await type("#password", process.env.STUDIO_ADMIN_PASSWORD!);
  await Promise.all([p.waitForNavigation({ waitUntil: "load" }), p.click("button.btn-main")]);
  await p.waitForSelector("#link");
  await new Promise((r) => setTimeout(r, 1500));
  await shot("home");
  const foreign = await p.evaluate(async () => (await fetch("/api/videos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: { kind: "link", link: "http://169.254.169.254/" }, format: "vertical", duration: 17, voice: null }) })).json());
  log("bad request:", JSON.stringify(foreign));
  await p.type("#link", "navonixx.com");
  await p.click("input[name=duration][value='15']");
  await p.click("form .btn-main");
  await p.waitForFunction(() => location.pathname.startsWith("/videos/"), { timeout: 60_000 });
  const id = new URL(p.url()).pathname.split("/").pop()!;
  await new Promise((r) => setTimeout(r, 9000));
  await shot("working");
  const wait = async () => {
    for (let last = ""; ; await new Promise((r) => setTimeout(r, 2000))) {
      const v = await p.evaluate(async (i) => (await fetch(`/api/videos/${i}`)).json(), id);
      if (v.step !== last) log(v.status, v.step, `${v.progress}%`);
      last = v.step;
      if (v.status === "Ready" || v.status === "Failed") return v;
      if (Date.now() - t0 > 540_000) throw new Error("took too long");
    }
  };
  let v = await wait();
  log(v.status, v.error ?? "", "AI + voice $", v.usd, JSON.stringify(v.checks?.filter((c: { ok: boolean }) => !c.ok)));
  const film = () => p.evaluate(async (i) => { const r = await fetch(`/api/videos/${i}/video.mp4`, { headers: { Range: "bytes=0-99" } }).catch((e) => ({ status: String(e), headers: new Headers() })); return `${r.status} ${r.headers.get("content-range") ?? ""}`; }, id);
  if (v.status === "Ready") {
    await p.reload({ waitUntil: "networkidle0" });
    log("film bytes (fetch may be refused by the page's own rules in the cloud):", await film());
    log("player:", await p.$eval("video", (e) => new Promise((ok) => { const go = () => ok(`${e.duration.toFixed(1)} s, ${e.videoWidth}x${e.videoHeight}`); if (e.readyState) go(); else { e.onloadedmetadata = go; e.onerror = () => ok("CAN'T PLAY"); setTimeout(() => ok("NO ANSWER"), 15_000); } })));
    await shot("ready");
    await p.setViewport({ width: 390, height: 844 });
    await shot("ready-phone");
    log("sideways scroll on phone:", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    await p.goto(base, { waitUntil: "networkidle0" });
    await shot("home-phone");
    log("sideways scroll on phone, home:", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    await p.setViewport({ width: 1280, height: 900 });
    await p.goto(`${base}/usage`, { waitUntil: "networkidle0" });
    await shot("usage");
    await p.goto(`${base}/videos/${id}`, { waitUntil: "networkidle0" });
    await type("[id='0-headline']", "Changed by hand");
    await p.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent === "Make it again")!.click());
    await new Promise((r) => setTimeout(r, 4000));
    v = await wait();
    log("again:", v.status, v.error ?? "", "version", v.version, v.board.scenes[0].headline);
  }
} finally {
  await b.close();
}
