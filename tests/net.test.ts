import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { test } from "node:test";
import { guardedProxy, isPublicAddress } from "../src/engine/net.ts";
import { captureSite, publicUrl } from "../src/engine/site.ts";

test("private, metadata and wrapped addresses are not public", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.16.0.1", "192.168.1.1", "0.0.0.0", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "2002:7f00:1::", "2001::1", "2001:0:1::", "64:ff9b::a9fe:a9fe"]) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111"]) assert.equal(isPublicAddress(ip), true, ip);
});
test("only plain public web addresses are accepted", () => {
  for (const u of ["file:///etc/passwd", "ftp://a.com", "http://user:pw@a.com", "http://localhost", "https://a.com:8080", "javascript:alert(1)"]) assert.throws(() => publicUrl(u), u);
  assert.equal(publicUrl("example.com").href, "https://example.com/");
});
test("the proxy refuses the local network, also behind a DNS name", async () => {
  let hits = 0;
  const inside = http.createServer((_q, r) => { hits++; r.end("secret"); });
  await new Promise<void>((f) => inside.listen(0, "127.0.0.1", f));
  const port = (inside.address() as net.AddressInfo).port;
  const proxy = await guardedProxy();
  const connect = (to: string) => new Promise<string>((ok) => {
    const s = net.connect(Number(new URL(proxy.url).port), "127.0.0.1", () => s.write(`CONNECT ${to} HTTP/1.1\r\nHost: ${to}\r\n\r\n`));
    let got = "";
    s.on("data", (d) => { got += d; s.end(); });
    s.on("error", () => {});
    s.on("close", () => ok(got));
  });
  for (const to of [`127.0.0.1:${port}`, "127.0.0.1:443", "localhost:443", "[::1]:443", "169.254.169.254:80", "2130706433:443", "0x7f.1:443", "example.com:22"]) assert.doesNotMatch(await connect(to), / 200 /, to);
  proxy.close();
  inside.close();
  assert.equal(hits, 0);
});
test("a website that points to the metadata server can't be opened", { skip: !process.env.CHROME_PATH, timeout: 60_000 }, async () => {
  await assert.rejects(captureSite("http://169.254.169.254/", "output"), /public website/);
});
