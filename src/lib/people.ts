import { randomInt } from "node:crypto";
import { z } from "zod";
import { NeedEmail, need, UserError } from "../engine/errors.ts";
import { connection, hash, mac, same } from "./secret.ts";
import { tellSite } from "./site-mail.ts";
import { bump } from "./stats.ts";
import { allow, change, get } from "./store.ts";

/** One entry per confirmed email, and one per visitor who made a video without giving one. */
export type Person = { id: string; createdAt: string; lastAt: string; email?: string; name?: string; newsletter?: boolean; asked?: boolean; total: number; month: string; used: number; links: string[] };

export const FREE_FIRST = 1;
/** Subscribers to the email list get more every month than people who only gave an address. */
export const FREE_EMAIL = () => Number(process.env.FREE_PER_MONTH || 1);
export const FREE_SUBSCRIBER = () => Number(process.env.FREE_PER_MONTH_SUBSCRIBER || 3);
const maxFor = (id: string, p: Person | null) => (!isUser(id) ? FREE_FIRST : p?.newsletter ? FREE_SUBSCRIBER() : FREE_EMAIL());
const now = () => new Date().toISOString();
const month = () => now().slice(0, 7);
const fresh = (id: string): Person => ({ id, createdAt: now(), lastAt: now(), total: 0, month: month(), used: 0, links: [] });
const isUser = (id: string) => id.startsWith("u");
/** People with an email get some every month, visitors one in total. */
const usedNow = (p: Person | null) => (!p ? 0 : isUser(p.id) ? (p.month === month() ? p.used : 0) : p.total);

export async function left(id: string) {
  const p = await get<Person>("people", id);
  const max = maxFor(id, p);
  return { left: Math.max(0, max - usedNow(p)), max, email: p?.email, newsletter: Boolean(p?.newsletter) };
}
/** Uses up one free video, or refuses. */
export async function charge(id: string, link: string) {
  try {
    await change<Person>("people", id, (old) => {
      const p = old ?? fresh(id);
      const max = maxFor(id, p);
      if (usedNow(p) >= max) throw isUser(id) ? new UserError(`You have used your free ${max === 1 ? "video" : `${max} videos`} for this month.${p.newsletter ? " New ones come on the 1st." : ` Subscribers to our emails get ${FREE_SUBSCRIBER()} a month.`}`) : new NeedEmail("Your first free video is used. Add your email to make more.");
      return { ...p, lastAt: now(), total: p.total + 1, month: month(), used: usedNow(p) + 1, links: [...new Set([link, ...p.links])].slice(0, 10) };
    });
  } catch (e) {
    if (e instanceof NeedEmail) await asked(id);
    throw e;
  }
}
/** A visitor reached the point where an email is asked for. Counted once for each visitor. */
export async function asked(id: string) {
  let first = false;
  await change<Person>("people", id, (p) => { first = Boolean(p && !p.asked && !isUser(id)); return first ? { ...p!, asked: true } : p; });
  if (first) await bump({ asked: 1 });
}
export const giveBack = (id: string) => change<Person>("people", id, (p) => p && { ...p, total: Math.max(0, p.total - 1), used: Math.max(0, p.used - 1) });

/** Joins the email list from inside the app; the address was confirmed at sign-in. */
export async function subscribe(id: string) {
  let joins = "";
  await change<Person>("people", id, (p) => { joins = p?.email && !p.newsletter ? p.email : ""; return joins ? { ...p!, newsletter: true } : p; });
  if (!joins) return;
  await bump({ subscribed: 1 });
  await join(joins);
}
// The website may be unreachable for a moment; the owner still sees the tick under People.
const join = (email: string) => tellSite({ type: "join", email }).catch((e) => console.error("[join]", e instanceof Error ? e.message : e));

/* Sign-in with a code by email */

export const SignIn = z.strictObject({ email: z.string().trim().toLowerCase().max(200).email("Enter an email address such as name@example.com"), name: z.string().trim().min(1, "Enter your name").max(60), newsletter: z.boolean() });
/** One mailbox is one person: "a.b+x@gmail.com" and "ab@gmail.com" arrive at the same place. */
export function personId(email: string) {
  let [box, host] = email.split("@");
  box = box.split("+")[0];
  if (host === "googlemail.com") host = "gmail.com";
  if (host === "gmail.com") box = box.replaceAll(".", "");
  return `u${hash(`${box}@${host}`).slice(0, 24)}`;
}
type Code = z.infer<typeof SignIn> & { code: string; tries: number; until: string };
const HOUR = 3_600_000;

export async function sendCode(input: unknown, ip: string) {
  const who = SignIn.parse(input);
  const id = personId(who.email);
  need(await allow(`codes-ip-${connection(ip)}`, 8, 24 * HOUR), "Too many codes were asked for from this connection today. Please try again tomorrow.");
  need(await allow(`codes-to-${id}`, 4, 24 * HOUR), "We already sent several codes to this address today. Use the newest one, or try again tomorrow.");
  need(await allow("codes-all", Number(process.env.CODES_PER_DAY || 100), 24 * HOUR), "We can't send more codes today. Please try again tomorrow.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await tellSite({ type: "code", email: who.email, code });
  await change<Code>("temp", `code-${id}`, () => ({ ...who, code: mac("code", `${id} ${code}`), tries: 0, until: new Date(Date.now() + 15 * 60_000).toISOString() }));
}

/** Checks the code and returns the person's id. A code works once and allows five tries. */
export async function checkCode(email: unknown, given: unknown): Promise<string> {
  const id = personId(SignIn.shape.email.parse(email));
  const typed = String(given ?? "").replace(/\D/g, "").slice(0, 6);
  let result: Code | "wrong" | "gone" = "gone";
  await change<Code>("temp", `code-${id}`, (c) => {
    if (!c || c.until < now() || c.tries >= 5) { result = "gone"; return c; }
    if (!same(c.code, mac("code", `${id} ${typed}`))) { result = "wrong"; return { ...c, tries: c.tries + 1 }; }
    result = c;
    return null;
  });
  const r = result as Code | "wrong" | "gone";
  if (r === "gone") throw new UserError("This code is no longer valid. Ask for a new one.");
  if (r === "wrong") throw new UserError("That code isn't right. Check the newest email.");
  let first = false;
  let joins = false;
  await change<Person>("people", id, (old) => {
    first = !old;
    joins = r.newsletter && !old?.newsletter;
    return { ...(old ?? fresh(id)), email: r.email, name: r.name, newsletter: Boolean(old?.newsletter || r.newsletter), lastAt: now() };
  });
  await bump({ signups: first ? 1 : 0, subscribed: joins ? 1 : 0 });
  if (joins) await join(r.email);
  return id;
}
