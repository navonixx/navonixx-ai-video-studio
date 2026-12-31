import { json, signedIn } from "../../../../lib/http.ts";
import { erase, redraw, video } from "../../../../lib/videos.ts";

type P = { params: Promise<{ id: string }> };
export const GET = (req: Request, { params }: P) => signedIn(req, async () => json(await video((await params).id)));
/** Draws the video again. With a storyboard in the body: with those changes. */
export const POST = (req: Request, { params }: P) => signedIn(req, async () => json(await redraw((await params).id, ((await req.json()) as { board?: unknown }).board)));
export const DELETE = (req: Request, { params }: P) => signedIn(req, async () => { await erase((await params).id); return json({ ok: true }); });
