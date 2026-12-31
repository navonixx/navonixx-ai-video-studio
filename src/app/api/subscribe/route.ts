import { need } from "../../../engine/errors.ts";
import { handle, json } from "../../../lib/http.ts";
import { subscribe } from "../../../lib/people.ts";

export const POST = (req: Request) => handle(req, async (w) => { need(w?.kind === "user", "Please add your email first"); await subscribe(w.id); return json({ ok: true }); });
