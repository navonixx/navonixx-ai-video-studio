import { clientIp, ownerSignIn, signOut } from "../../../lib/auth.ts";
import { handle, json } from "../../../lib/http.ts";

export const POST = (req: Request) => handle(req, async () => { await ownerSignIn(String(((await req.json()) as { password?: unknown }).password ?? "").slice(0, 200), clientIp(req.headers)); return json({ ok: true }); });
export const DELETE = (req: Request) => handle(req, async () => { await signOut(); return json({ ok: true }); });
