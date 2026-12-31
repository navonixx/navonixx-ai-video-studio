import type { Who } from "./auth.ts";
import { FREE_EMAIL, FREE_FIRST, FREE_SUBSCRIBER, left } from "./people.ts";

export type Me = { kind: "owner" | "user" | "visitor"; email?: string; newsletter: boolean; left: number; max: number; offer: { email: number; subscriber: number } };
/** What the page may know about the person looking at it. */
export async function me(w: Who | null): Promise<Me> {
  const offer = { email: FREE_EMAIL(), subscriber: FREE_SUBSCRIBER() };
  if (!w) return { kind: "visitor", newsletter: false, left: FREE_FIRST, max: FREE_FIRST, offer };
  if (w.kind === "owner") return { kind: "owner", newsletter: false, left: 999, max: 999, offer };
  return { kind: w.kind, ...(await left(w.id)), offer };
}
