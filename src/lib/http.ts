import { z } from "zod";
import { UserError } from "../engine/errors.ts";
import { isSignedIn } from "./auth.ts";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export function fail(e: unknown) {
  if (e instanceof UserError) return json({ error: e.message }, 400);
  if (e instanceof z.ZodError) return json({ error: e.issues.slice(0, 3).map((i) => `${i.path.filter((p) => typeof p === "string" && p !== "from").join(" ") || "Input"}: ${i.message}`).join(". ") }, 400);
  if (e instanceof SyntaxError) return json({ error: "That request couldn't be read" }, 400);
  console.error("[video]", e instanceof Error ? e.stack : e);
  return json({ error: "Something went wrong on our side. Please try again." }, 500);
}
/** Blocks changes another website tries to make with your cookie. */
export function sameOrigin(req: Request) {
  try { return new URL(req.headers.get("origin") ?? "").host === req.headers.get("host"); } catch { return false; }
}
export async function signedIn(req: Request, fn: () => Promise<Response>) {
  try {
    if (!(await isSignedIn())) return json({ error: "Please sign in again" }, 401);
    if (req.method !== "GET" && !sameOrigin(req)) return json({ error: "Request blocked: wrong origin" }, 403);
    if (Number(req.headers.get("content-length") ?? 0) > 100_000) return json({ error: "That request is too large" }, 413);
    return await fn();
  } catch (e) {
    return fail(e);
  }
}
