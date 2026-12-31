import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { NeedEmail } from "../src/engine/errors.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-web-"));
Object.assign(process.env, { DATA_DIR: dir, VIDEOS_PER_DAY: "3", VIDEOS_PER_MONTH: "4", AI_DAILY_USD: "0.5", FIRESTORE_DATABASE: "", MEDIA_BUCKET: "", AI_STOP: "", STUDIO_SESSION_KEY: "k".repeat(40) });
const { change, get, passed } = await import("../src/lib/store.ts");
const { claim, count, create, erase, forget, redraw, shown, usage, video, videos } = await import("../src/lib/videos.ts");
const people = await import("../src/lib/people.ts");
const { visit } = await import("../src/lib/stats.ts");
type Video = import("../src/lib/videos.ts").Video;
type Who = import("../src/lib/auth.ts").Who;
type Person = import("../src/lib/people.ts").Person;
const owner: Who = { kind: "owner", id: "owner" };
const ann: Who = { kind: "visitor", id: `v${"a".repeat(24)}` };
const bob: Who = { kind: "visitor", id: `v${"b".repeat(24)}` };
const put = (x: Partial<Video>) => change<Video>("videos", x.id!, () => ({ owner: "owner", request: { from: { kind: "text", name: "A", address: "a.com", text: "x".repeat(50) }, format: "square", duration: 15, voice: null, instructions: "" }, status: "Ready", step: "", progress: 100, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1, usd: 0.02, ...x }) as Video);
const id = (c: string) => c.repeat(16);

/** A stand-in for navonixx.com that checks the signature and keeps the messages. */
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const inbox: { type: string; email: string; code?: string }[] = [];
const site = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)).on("end", () => { const ok = verify(null, Buffer.from(b), publicKey, Buffer.from(String(q.headers["x-signature"]), "base64")); if (ok) inbox.push(JSON.parse(b)); r.statusCode = ok ? 200 : 401; r.end("{}"); }); });
await new Promise<void>((ok) => site.listen(0, "127.0.0.1", ok));
process.env.SITE_URL = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
process.env.SITE_SIGNING_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
test.after(() => { site.close(); });

test("limits: requests at the same time can't pass the daily limit, and a refused one isn't counted", async () => {
  const r = await Promise.allSettled(Array.from({ length: 6 }, () => count(1, 0)));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 3);
  assert.equal((await usage()).today.videos, 3);
  await change("spend", new Date().toISOString().slice(0, 10), () => null);
  await count(1, 0);
  await assert.rejects(count(1, 0), /month's limit/);
  assert.equal((await usage()).today.videos, 1);
  await count(0, 0.4);
  await assert.rejects(count(0, 0.2), /AI limit/);
  process.env.AI_STOP = "1";
  await assert.rejects(count(1, 0), /emergency stop/);
  process.env.AI_STOP = "";
});

test("bad input is refused before anything is stored or counted", async () => {
  const before = await usage();
  const ok = { from: { kind: "link", link: "a.com" }, format: "square", duration: 15, voice: null };
  for (const bad of [{ ...ok, duration: 17 }, { ...ok, voice: "someone-else" }, { ...ok, extra: 1 }, { ...ok, from: { kind: "file", path: "/etc/passwd" } }]) await assert.rejects(create(bad, owner, "1.1.1.1"));
  assert.deepEqual(await usage(), before);
  for (const x of ["../../../etc", "a/b", "", "A".repeat(16)]) await assert.rejects(video(x, owner), /No video/);
});

test("a video that is being made can't be changed or deleted; an abandoned one shows as failed", async () => {
  await put({ id: id("a"), status: "Working" });
  await assert.rejects(erase(id("a"), owner), /still being made/);
  await assert.rejects(redraw(id("a"), owner, "1.1.1.1"), /still being made/);
  await put({ id: id("b"), status: "Working", updatedAt: new Date(Date.now() - 20 * 60_000).toISOString() });
  assert.equal((await video(id("b"), owner)).status, "Failed");
  await erase(id("b"), owner);
  assert.equal(await get("videos", id("b")), null);
});

test("nobody can see, change or delete someone else's video", async () => {
  await put({ id: id("c"), owner: ann.id });
  assert.equal((await video(id("c"), ann)).id, id("c"));
  for (const w of [bob, null, { kind: "user", id: `u${"a".repeat(24)}` } as Who]) await assert.rejects(video(id("c"), w), /No video/);
  await assert.rejects(erase(id("c"), bob), /No video/);
  await assert.rejects(redraw(id("c"), bob, "1.1.1.1"), /No video/);
  assert.deepEqual((await videos(bob)).length, 0);
  assert.deepEqual(await videos(null), []);
  assert.equal(shown(await video(id("c"), ann), ann).usd, 0);
});

test("one free video without an email, then the email is asked for; a failed one is given back", async () => {
  await people.charge(bob.id, "b.com");
  await assert.rejects(people.charge(bob.id, "b.com"), NeedEmail);
  await assert.rejects(people.charge(bob.id, "b.com"), NeedEmail);
  await people.giveBack(bob.id);
  await people.charge(bob.id, "b.com");
  const day = await get<{ asked: number }>("stats", new Date().toISOString().slice(0, 10));
  assert.equal(day?.asked, 1); // the same visitor counts once
});

test("the emailed code signs in once, brings the videos along and subscribes only who ticked the box", async () => {
  await put({ id: id("d"), owner: bob.id, expires: new Date(Date.now() + 1000).toISOString() });
  await people.sendCode({ name: "Bob", email: "Bob.B+x@Gmail.com", newsletter: false }, "2.2.2.2");
  const mail = inbox.at(-1)!;
  assert.equal(mail.type, "code");
  await assert.rejects(people.checkCode("bob.b+x@gmail.com", mail.code === "000000" ? "000001" : "000000"), /isn't right/);
  const user = await people.checkCode("bobb@gmail.com", mail.code); // the same mailbox in another spelling
  await assert.rejects(people.checkCode("bobb@gmail.com", mail.code), /no longer valid/);
  await claim(bob.id, user);
  assert.equal((await video(id("d"), { kind: "user", id: user })).id, id("d"));
  await assert.rejects(video(id("d"), bob), /No video/);
  assert.equal(inbox.filter((m) => m.type === "join").length, 0);
  assert.deepEqual(await people.left(user), { left: 1, max: 1, email: "bob.b+x@gmail.com", newsletter: false });
  await people.subscribe(user);
  await people.subscribe(user);
  assert.equal(inbox.filter((m) => m.type === "join").length, 1);
  assert.equal((await people.left(user)).max, 3);
  await forget(user);
  assert.equal(await get("videos", id("d")), null);
  assert.equal(await get<Person>("people", user), null);
});

test("codes can't be guessed or used to flood an inbox", async () => {
  const ask = (email: string, ip: string) => people.sendCode({ name: "E", email, newsletter: true }, ip);
  await ask("eve@example.org", "3.3.3.3");
  const code = inbox.at(-1)!.code!;
  const wrong = code === "111111" ? "222222" : "111111";
  for (let i = 0; i < 5; i++) await assert.rejects(people.checkCode("eve@example.org", wrong), /isn't right/);
  await assert.rejects(people.checkCode("eve@example.org", code), /no longer valid/);
  for (let i = 0; i < 3; i++) await ask("eve@example.org", "3.3.3.3");
  await assert.rejects(ask("eve+1@example.org", "4.4.4.4"), /already sent/);
});

test("visits: a browser counts as one visitor a day, and its address isn't stored", async () => {
  for (let i = 0; i < 3; i++) await visit("5.5.5.5", "Firefox", "www.navonixx.com");
  await visit("5.5.5.5", "Safari", "<script>");
  const d = await get<{ visits: number; visitors: number; from: Record<string, number> }>("stats", new Date().toISOString().slice(0, 10));
  assert.deepEqual([d?.visits, d?.visitors, d?.from], [4, 2, { "navonixx.com": 1, direct: 1 }]);
  assert.ok(!fs.readFileSync(path.join(dir, "studio.db")).includes("5.5.5.5") && !fs.readFileSync(path.join(dir, "studio.db-wal")).includes("5.5.5.5"));
  await put({ id: id("e"), expires: "2020-01-01T00:00:00.000Z" });
  assert.deepEqual(await passed("videos", "expires", 5), [id("e")]);
});
