import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { need, UserError } from "../engine/errors.ts";
import { connection, hash, mac, same } from "./secret.ts";
import { allow, change, get } from "./store.ts";

/** Who is asking: the owner (password), a person with a confirmed email, or a visitor without one. */
export type Who = { kind: "owner" | "user" | "visitor"; id: string };
const OWNER_COOKIE = "video_session";
const COOKIE = "video_me";
const DAY = 86_400_000;
const MAX_FAILS = 8;
const password = () => process.env.STUDIO_ADMIN_PASSWORD ?? "";
/** The password is part of the signature: changing it signs the owner out everywhere. */
const ownerMac = (until: string) => mac(`owner ${hash(password())}`, until);
const options = (days: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production" && !process.env.STUDIO_LOCAL, sameSite: "lax" as const, path: "/", maxAge: (days * DAY) / 1000 });

export async function who(): Promise<Who | null> {
  // Cookies are read first: that makes every page that asks dynamic.
  const jar = await cookies();
  const [until, sign] = (jar.get(OWNER_COOKIE)?.value ?? "").split(".");
  if (password() && sign && same(sign, ownerMac(until)) && Number(until) > Date.now()) return { kind: "owner", id: "owner" };
  const [id, end, seal] = (jar.get(COOKIE)?.value ?? "").split(".");
  if (seal && same(seal, mac("me", `${id}.${end}`)) && Number(end) > Date.now()) return { kind: id.startsWith("u") ? "user" : "visitor", id };
  return null;
}
async function remember(id: string, days: number) {
  const body = `${id}.${Date.now() + days * DAY}`;
  (await cookies()).set(COOKIE, `${body}.${mac("me", body)}`, options(days));
}
export async function newVisitor(): Promise<Who> {
  const id = `v${randomBytes(12).toString("hex")}`;
  await remember(id, 180);
  return { kind: "visitor", id };
}
export const rememberUser = (id: string) => remember(id, 90);

/** Cloud Run adds the real caller as the last entry; earlier ones can be made up. */
export const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "local";

export async function ownerSignIn(given: string, ip: string) {
  need(password().length >= 12, "The studio password isn't set up yet");
  const key = `login-${connection(ip)}`;
  const fails = await get<{ n: number; until: string }>("temp", key);
  need(!fails || fails.until < new Date().toISOString() || fails.n < MAX_FAILS, "Too many wrong passwords. Try again in 15 minutes.");
  if (!same(given, password())) {
    await allow(key, Infinity, 15 * 60_000);
    throw new UserError("Wrong password");
  }
  const until = String(Date.now() + 14 * DAY);
  (await cookies()).set(OWNER_COOKIE, `${until}.${ownerMac(until)}`, options(14));
}
export async function signOut() {
  const jar = await cookies();
  jar.delete(OWNER_COOKIE);
  jar.delete(COOKIE);
}
