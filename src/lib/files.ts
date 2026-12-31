import fs from "node:fs";
import path from "node:path";
import type { Bucket } from "@google-cloud/storage";
import { need } from "../engine/errors.ts";
import { dataDir } from "./store.ts";

/** Private files: a Cloud Storage bucket, or a folder on your own computer. */
export const TYPES = { "video.mp4": "video/mp4", "thumbnail.jpg": "image/jpeg", "subtitles.srt": "application/x-subrip", "desktop.jpeg": "image/jpeg", "phone.jpeg": "image/jpeg" } as const;
export type FileName = keyof typeof TYPES;
export const hasBucket = () => Boolean(process.env.MEDIA_BUCKET);
const g = globalThis as unknown as { __bucket?: Bucket };
async function bucket() {
  if (!g.__bucket) {
    const { Storage } = await import("@google-cloud/storage");
    g.__bucket = new Storage().bucket(process.env.MEDIA_BUCKET!);
  }
  return g.__bucket;
}
const folder = (id: string) => { need(/^[a-z0-9]{16}$/.test(id), "Invalid video"); return `videos/${id}`; };
export const localFile = (id: string, name: FileName) => path.join(dataDir(), folder(id), name);

export async function save(id: string, name: FileName, from: string) {
  if (hasBucket()) return void (await (await bucket()).upload(from, { destination: `${folder(id)}/${name}`, resumable: false, metadata: { contentType: TYPES[name], cacheControl: "private, max-age=0" } }));
  fs.mkdirSync(path.dirname(localFile(id, name)), { recursive: true });
  fs.copyFileSync(from, localFile(id, name));
}
export async function load(id: string, name: FileName, to: string): Promise<boolean> {
  if (!hasBucket()) { if (!fs.existsSync(localFile(id, name))) return false; fs.copyFileSync(localFile(id, name), to); return true; }
  const f = (await bucket()).file(`${folder(id)}/${name}`);
  if (!(await f.exists())[0]) return false;
  await f.download({ destination: to });
  return true;
}
export async function removeAll(id: string) {
  if (hasBucket()) await (await bucket()).deleteFiles({ prefix: `${folder(id)}/` });
  else fs.rmSync(path.join(dataDir(), folder(id)), { recursive: true, force: true });
}
/** A link that works for one hour. */
export async function signed(id: string, name: FileName, download?: string) {
  const [url] = await (await bucket()).file(`${folder(id)}/${name}`).getSignedUrl({ version: "v4", action: "read", expires: Date.now() + 3_600_000, ...(download ? { responseDisposition: `attachment; filename="${download}"` } : {}) });
  return url;
}
