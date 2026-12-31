import { need } from "../../../../engine/errors.ts";
import { clientIp } from "../../../../lib/auth.ts";
import { handle, json } from "../../../../lib/http.ts";
import { erase, redraw, shown, video } from "../../../../lib/videos.ts";

type P = { params: Promise<{ id: string }> };
export const GET = (req: Request, { params }: P) => handle(req, async (w) => json(shown(await video((await params).id, w), w)));
/** Draws the video again. With a storyboard in the body: with those changes. */
export const POST = (req: Request, { params }: P) => handle(req, async (w) => { need(w, "No video with that id"); return json(shown(await redraw((await params).id, w, clientIp(req.headers), ((await req.json()) as { board?: unknown }).board), w)); });
export const DELETE = (req: Request, { params }: P) => handle(req, async (w) => { need(w, "No video with that id"); await erase((await params).id, w); return json({ ok: true }); });
