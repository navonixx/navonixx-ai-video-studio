import { clientIp } from "../../../lib/auth.ts";
import { handle, json } from "../../../lib/http.ts";
import { asked } from "../../../lib/people.ts";
import { visit } from "../../../lib/stats.ts";

/** Counts a page view, or that the email question was shown. The owner's own visits don't count. */
export const POST = (req: Request) =>
  handle(req, async (w) => {
    const { from, event } = (await req.json()) as { from?: unknown; event?: unknown };
    if (w?.kind === "owner") return json({ ok: true });
    if (event === "asked") { if (w) await asked(w.id); } else await visit(clientIp(req.headers), (req.headers.get("user-agent") ?? "").slice(0, 300), String(from ?? "").toLowerCase());
    return json({ ok: true });
  });
