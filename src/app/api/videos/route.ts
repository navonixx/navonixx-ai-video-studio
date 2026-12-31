import { json, signedIn } from "../../../lib/http.ts";
import { create, usage, videos } from "../../../lib/videos.ts";

export const GET = (req: Request) => signedIn(req, async () => { const [list, use] = await Promise.all([videos(), usage()]); return json({ videos: list, usage: use }); });
export const POST = (req: Request) => signedIn(req, async () => json(await create(await req.json())));
