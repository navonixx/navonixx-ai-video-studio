import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const same = (a: string, b: string) => timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
/** A code only this app can make. `use` keeps codes for different purposes apart. */
export function mac(use: string, body: string) {
  const key = process.env.STUDIO_SESSION_KEY ?? "";
  if (key.length < 32) throw new Error("STUDIO_SESSION_KEY must be set (32+ characters)");
  return createHmac("sha256", key).update(`${use}\n${body}`).digest("base64url");
}
/** Stands for a visitor's connection for one day. The address itself is never stored. */
export function connection(ip: string) {
  const net = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip; // one home has a whole IPv6 /64
  return mac("connection", `${new Date().toISOString().slice(0, 10)} ${net}`).slice(0, 24);
}
