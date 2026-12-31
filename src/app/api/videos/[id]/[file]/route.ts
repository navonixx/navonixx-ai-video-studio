import fs from "node:fs";
import { Readable } from "node:stream";
import { need, NeedEmail } from "../../../../../engine/errors.ts";
import { hasBucket, localFile, signed, TYPES, type FileName } from "../../../../../lib/files.ts";
import { handle } from "../../../../../lib/http.ts";
import { bump } from "../../../../../lib/stats.ts";
import { video } from "../../../../../lib/videos.ts";

export const GET = (req: Request, { params }: { params: Promise<{ id: string; file: string }> }) =>
  handle(req, async (w) => {
    const { id, file } = await params;
    const v = await video(id, w);
    need(Object.hasOwn(TYPES, file) && v.version > 0, "No such file");
    const name = file as FileName;
    const title = (v.board?.title ?? "video").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "video";
    const as = new URL(req.url).searchParams.has("download") ? `${title}-${v.request.format}.${name.split(".").at(-1)}` : undefined;
    if (as && w?.kind === "visitor") throw new NeedEmail("Add your email to download your video.");
    if (as && name === "video.mp4" && w?.kind === "user") await bump({ downloads: 1 });
    if (hasBucket()) return new Response(null, { status: 302, headers: { Location: await signed(id, name, as), "Cache-Control": "private, max-age=3000" } });
    const path = localFile(id, name);
    need(fs.existsSync(path), "No such file");
    const size = fs.statSync(path).size;
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
    const start = range ? Number(range[1]) : 0;
    const end = range?.[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) return new Response(null, { status: 416 });
    return new Response(Readable.toWeb(fs.createReadStream(path, { start, end })) as unknown as BodyInit, { status: range ? 206 : 200, headers: { "Content-Type": TYPES[name], "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3000", ...(as ? { "Content-Disposition": `attachment; filename="${as}"` } : {}), ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}) } });
  });
