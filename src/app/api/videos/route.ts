import { clientIp, newVisitor } from "../../../lib/auth.ts";
import { handle, json } from "../../../lib/http.ts";
import { create, shown, videos } from "../../../lib/videos.ts";

export const GET = (req: Request) => handle(req, async (w) => json({ videos: (await videos(w)).map((v) => shown(v, w)) }));
export const POST = (req: Request) => handle(req, async (given) => {
  const body = await req.json();
  const w = given ?? (await newVisitor());
  return json(shown(await create(body, w, clientIp(req.headers)), w));
});
