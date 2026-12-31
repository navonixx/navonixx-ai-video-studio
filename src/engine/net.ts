import dns from "node:dns";
import http from "node:http";
import net from "node:net";

/** SSRF protection. The browser that opens a stranger's website can only reach public addresses through this proxy. */
const blocked = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) blocked.addSubnet(ip, bits, "ipv4");

/** Ordinary public IPv4, or global-unicast IPv6 that doesn't wrap an IPv4 address. */
export function isPublicAddress(ip: string) {
  if (net.isIPv4(ip)) return !blocked.check(ip, "ipv4");
  return net.isIPv6(ip) && /^[23]/i.test(ip) && ip.split(":")[0].length === 4 && !/^(2002|2001:0{0,4}:|2001:db8:)/i.test(ip);
}

/** Checked while connecting, so a DNS answer can't change between the check and the use. */
export const safeLookup: net.LookupFunction = (host, options, cb) => {
  dns.lookup(host, { all: true }, (err, found) => {
    const ok = found?.filter((a) => isPublicAddress(a.address)) ?? [];
    if (err || !ok.length) return cb(err ?? new Error("Address not allowed"), "", 4);
    if (options.all) (cb as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, ok);
    else cb(null, ok[0].address, ok[0].family);
  });
};

type Limits = { maxBytes?: number };

/** A forward proxy on 127.0.0.1 that only connects to public addresses on ports 80 and 443. */
export async function guardedProxy({ maxBytes = 60 * 1024 * 1024 }: Limits = {}) {
  let bytes = 0;
  const refused: string[] = [];
  const sockets = new Set<net.Socket>();
  const track = <T extends net.Socket>(s: T) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
    s.on("error", () => s.destroy());
    return s;
  };
  const meter = (s: net.Socket) => s.on("data", (d) => { if ((bytes += d.length) > maxBytes) for (const x of sockets) x.destroy(); });
  const allowed = (host: string, port: number) => {
    const name = host.replace(/^\[|\]$/g, "");
    // Node skips the lookup for a literal IP address, so those are checked here.
    const ok = (port === 80 || port === 443) && (!net.isIP(name) || isPublicAddress(name));
    if (!ok) refused.push(`${host}:${port}`);
    return ok;
  };

  const server = http.createServer((req, res) => {
    let url: URL;
    try { url = new URL(req.url ?? ""); } catch { return void res.writeHead(400).end(); }
    if (url.protocol !== "http:" || !allowed(url.hostname, Number(url.port || 80))) return void res.writeHead(403).end();
    const { "proxy-connection": _p, ...headers } = req.headers;
    const out = http.request(url, { method: req.method, headers, lookup: safeLookup, timeout: 20_000 }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    out.on("socket", (s) => { if (!sockets.has(s)) meter(track(s)); });
    out.on("timeout", () => out.destroy());
    out.on("error", (e) => { if (e.message === "Address not allowed") refused.push(url.host); res.headersSent ? res.destroy() : res.writeHead(502).end(); });
    req.pipe(out);
  });
  server.on("connection", track);
  server.on("connect", (req, client: net.Socket, head) => {
    const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(req.url ?? "");
    if (!m || !allowed(m[1], Number(m[2]))) return void client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    const up = track(net.connect({ host: m[1].replace(/^\[|\]$/g, ""), port: Number(m[2]), lookup: safeLookup }));
    meter(up);
    up.on("connect", () => { client.write("HTTP/1.1 200 OK\r\n\r\n"); up.write(head); up.pipe(client).pipe(up); });
    up.on("error", (e) => { if (e.message === "Address not allowed") refused.push(m[1]); client.destroy(); });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`,
    refused,
    get bytes() { return bytes; },
    get full() { return bytes > maxBytes; },
    close: () => { for (const s of sockets) s.destroy(); server.close(); },
  };
}
