import { clientIp, rememberUser } from "../../../lib/auth.ts";
import { handle, json } from "../../../lib/http.ts";
import { checkCode, sendCode } from "../../../lib/people.ts";
import { claim } from "../../../lib/videos.ts";

/** Step 1: sends a code to the address. */
export const POST = (req: Request) => handle(req, async () => { await sendCode(await req.json(), clientIp(req.headers)); return json({ ok: true }); });
/** Step 2: the code signs the person in and brings along the videos made before. */
export const PUT = (req: Request) =>
  handle(req, async (w) => {
    const { email, code } = (await req.json()) as { email?: unknown; code?: unknown };
    const id = await checkCode(email, code);
    if (w?.kind === "visitor") await claim(w.id, id);
    await rememberUser(id);
    return json({ ok: true });
  });
