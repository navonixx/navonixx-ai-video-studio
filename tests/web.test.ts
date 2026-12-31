import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-web-"));
Object.assign(process.env, { DATA_DIR: dir, VIDEOS_PER_DAY: "3", VIDEOS_PER_MONTH: "4", AI_DAILY_USD: "0.5", FIRESTORE_DATABASE: "", MEDIA_BUCKET: "", AI_STOP: "" });
const { change, get } = await import("../src/lib/store.ts");
const { count, create, erase, redraw, usage, video } = await import("../src/lib/videos.ts");
type Video = import("../src/lib/videos.ts").Video;
const put = (x: Partial<Video>) => change<Video>("videos", x.id!, () => ({ request: { from: { kind: "text", name: "A", address: "a.com", text: "x".repeat(50) }, format: "square", duration: 15, voice: null, instructions: "" }, status: "Ready", step: "", progress: 100, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), version: 1, usd: 0, ...x }) as Video);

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
  for (const bad of [{ ...ok, duration: 17 }, { ...ok, voice: "someone-else" }, { ...ok, extra: 1 }, { ...ok, from: { kind: "file", path: "/etc/passwd" } }]) await assert.rejects(create(bad));
  assert.deepEqual(await usage(), before);
  for (const id of ["../../../etc", "a/b", "", "A".repeat(16)]) await assert.rejects(video(id), /No video/);
});

test("a video that is being made can't be changed or deleted; an abandoned one shows as failed", async () => {
  await put({ id: "a".repeat(16), status: "Working" });
  await assert.rejects(erase("a".repeat(16)), /still being made/);
  await assert.rejects(redraw("a".repeat(16)), /still being made/);
  await put({ id: "b".repeat(16), status: "Working", updatedAt: new Date(Date.now() - 20 * 60_000).toISOString() });
  assert.equal((await video("b".repeat(16))).status, "Failed");
  await erase("b".repeat(16));
  assert.equal(await get("videos", "b".repeat(16)), null);
});
