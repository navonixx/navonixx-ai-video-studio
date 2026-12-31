import { createPrivateKey, sign } from "node:crypto";
import { UserError } from "../engine/errors.ts";

/**
 * navonixx.com sends the emails and keeps the mailing list. Requests are signed (Ed25519): the private
 * key is only here, the website holds the public half, so no mail password is shared between the two.
 */
export async function tellSite(message: { type: "code"; email: string; code: string } | { type: "join"; email: string }) {
  const { SITE_SIGNING_KEY: key, SITE_URL: site = "https://www.navonixx.com" } = process.env;
  if (!key) throw new UserError("Sign-in by email isn't set up yet");
  const body = JSON.stringify({ ...message, at: Date.now() });
  const signature = sign(null, Buffer.from(body), createPrivateKey({ key: Buffer.from(key, "base64"), format: "der", type: "pkcs8" })).toString("base64");
  const r = await fetch(`${site}/api/video-studio`, { method: "POST", headers: { "Content-Type": "application/json", "X-Signature": signature }, body, redirect: "error", signal: AbortSignal.timeout(25_000) }).catch(() => null);
  if (!r?.ok) {
    console.error("[site]", message.type, r?.status ?? "no answer");
    throw new UserError("We couldn't send the email just now. Please try again in a few minutes.");
  }
}
