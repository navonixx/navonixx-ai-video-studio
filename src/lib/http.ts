import { z } from "zod";
import { NeedEmail, UserError } from "../engine/errors.ts";
import { who, type Who } from "./auth.ts";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export function fail(e: unknown) {
  if (e instanceof NeedEmail) return json({ error: e.message, needEmail: true }, 403);
  if (e instanceof UserError) return json({ error: e.message }, 400);
  if (e instanceof z.ZodError) return json({ error: e.issues.slice(0, 3).map((i) => `${i.path.filter((p) => typeof p === "string" && p !== "from").join(" ") || "Input"}: ${i.message}`).join(". ") }, 400);
  if (e instanceof SyntaxError) return json({ error: "That request couldn't be read" }, 400);
  console.error("[video]", e instanceof Error ? e.stack : e);
  return json({ error: "Something went wrong on our side. Please try again." }, 500);
}
/** Blocks changes another website tries to make with your cookie. */
function sameOrigin(req: Request) {
  try { return new URL(req.headers.get("origin") ?? "").host === req.headers.get("host"); } catch { return false; }
}
/** Every API route runs through this: origin, size, who is asking, and errors people can read. */
export async function handle(req: Request, fn: (w: Who | null) => Promise<Response>, only?: "owner") {
  try {
    if (req.method !== "GET" && !sameOrigin(req)) return json({ error: "Request blocked: wrong origin" }, 403);
    if (Number(req.headers.get("content-length") ?? 0) > 100_000) return json({ error: "That request is too large" }, 413);
    const w = await who();
    if (only && w?.kind !== only) return json({ error: "Please sign in" }, 401);
    return await fn(w);
  } catch (e) {
    return fail(e);
  }
}
