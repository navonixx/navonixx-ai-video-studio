import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { need, UserError } from "../engine/errors.ts";
import { change, get } from "./store.ts";

const COOKIE = "video_session";
const DAYS = 14;
const MAX_FAILS = 8;
const password = () => process.env.STUDIO_ADMIN_PASSWORD ?? "";
const hash = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));
/** The password is part of the signature: changing it signs everyone out. */
function mac(body: string) {
  const key = process.env.STUDIO_SESSION_KEY ?? "";
  if (key.length < 32) throw new Error("STUDIO_SESSION_KEY must be set (32+ characters)");
  return createHmac("sha256", key).update(`${hash(password()).toString("hex")}.${body}`).digest("base64url");
}

export async function isSignedIn() {
  // The cookie is read first: that makes the page dynamic, also in a build where no password exists.
  const token = (await cookies()).get(COOKIE)?.value;
  if (!password() || !token) return false;
  const [until, sign] = token.split(".");
  return Boolean(sign) && same(sign, mac(until)) && Number(until) > Date.now();
}

/** Cloud Run adds the real caller as the last entry; earlier ones can be made up. */
export const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";

export async function signIn(given: string, ip: string) {
  need(password().length >= 12, "The studio password isn't set up yet");
  type Fails = { n: number; until: string };
  const key = `login-${hash(ip).toString("hex").slice(0, 32)}`;
  const now = new Date().toISOString();
  const fails = await get<Fails>("temp", key);
  need(!fails || fails.until < now || fails.n < MAX_FAILS, "Too many wrong passwords. Try again in 15 minutes.");
  if (!same(given, password())) {
    await change<Fails>("temp", key, (old) => (old && old.until > now ? { ...old, n: old.n + 1 } : { n: 1, until: new Date(Date.now() + 15 * 60_000).toISOString() }));
    throw new UserError("Wrong password");
  }
  const until = String(Date.now() + DAYS * 86_400_000);
  (await cookies()).set(COOKIE, `${until}.${mac(until)}`, { httpOnly: true, secure: process.env.NODE_ENV === "production" && !process.env.STUDIO_LOCAL, sameSite: "lax", path: "/", maxAge: DAYS * 86_400 });
}
export const signOut = async () => void (await cookies()).delete(COOKIE);
