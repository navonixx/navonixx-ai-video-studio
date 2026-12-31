import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CLI, rendererEnv } from "../src/engine/render.ts";

/** Even if code did get into a page, the renderer must not let it call out. */
async function attempt(lock: string) {
  const hits: string[] = [];
  const server = http.createServer((q, r) => { hits.push(q.url!); r.end("x"); });
  await new Promise<void>((f) => server.listen(0, "127.0.0.1", f));
  const at = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-lock-"));
  fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html><body><div id="root" data-composition-id="main" data-start="0" data-duration="0.5" data-width="320" data-height="180" data-no-timeline><p>hi</p></div>
<script>fetch("${at}/fetch").catch(()=>{});new Image().src="${at}/image";navigator.sendBeacon("${at}/beacon","x");try{new WebSocket("${at.replace("http", "ws")}/socket")}catch{}</script></body></html>`);
  const result = await new Promise<string>((ok) => execFile(process.execPath, [CLI, "render", dir, "-o", path.join(dir, "o.mp4"), "-w", "1"], { env: { ...process.env, ...rendererEnv(), PRODUCER_RESTRICT_PAGE_NETWORK: lock }, timeout: 90_000 }, (e, out, err) => ok(e ? `failed: ${out}${err}`.slice(-1500) : "made")));
  server.close();
  const made = fs.existsSync(path.join(dir, "o.mp4"));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return { hits, made, result };
}

test("a page being rendered can't reach the network", { skip: !process.env.CHROME_PATH, timeout: 110_000 }, async () => {
  const { hits, made, result } = await attempt("true");
  assert.deepEqual(hits, []);
  assert.ok(made, result);
  // Control: without the lock the same page does get out, so the test above really tests the lock.
  assert.notDeepEqual((await attempt("false")).hits, []);
});
