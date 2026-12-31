import { clientIp, signIn, signOut } from "../../../lib/auth.ts";
import { fail, json, sameOrigin } from "../../../lib/http.ts";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Request blocked: wrong origin" }, 403);
  try {
    await signIn(String(((await req.json()) as { password?: unknown }).password ?? "").slice(0, 200), clientIp(req.headers));
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "Request blocked: wrong origin" }, 403);
  await signOut();
  return json({ ok: true });
}
