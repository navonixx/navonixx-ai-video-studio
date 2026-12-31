import { need } from "./errors.ts";
import type { Source } from "./write.ts";

/** A public GitHub repository, read through GitHub's API only. Its files are text to us; nothing is cloned or run. */
export async function readRepository(link: string): Promise<{ source: Source; homepage: string | null }> {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(link.trim());
  need(m && !/^\.+$/.test(m[2]), "Use the address of a public repository, for example https://github.com/owner/name");
  const get = async (path: string, accept: string) => {
    const r = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}${path}`, { headers: { Accept: accept, "User-Agent": "video-studio" }, signal: AbortSignal.timeout(20_000) });
    need(r.status !== 403 && r.status !== 429, "GitHub is limiting requests right now. Try again in an hour.");
    return r.ok ? r : null;
  };
  const info = await get("", "application/vnd.github+json");
  need(info, "That repository doesn't exist or isn't public");
  const d = (await info.json()) as { name: string; description: string | null; homepage: string | null; topics?: string[] };
  const readme = ((await (await get("/readme", "application/vnd.github.raw+json"))?.text()) ?? "").slice(0, 60_000);
  const text = readme.replace(/```[\s\S]*?```/g, " ").replace(/<[^>]+>/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n");
  return {
    source: { title: d.name, description: d.description ?? "", headings: [...readme.matchAll(/^#{1,3} (.+)$/gm)].map((x) => x[1].replace(/[#*`]/g, "").trim().slice(0, 120)).slice(0, 24), actions: d.topics ?? [], text: text.slice(0, 6000), address: `github.com/${m[1]}/${d.name}`.slice(0, 60), colors: null, pictures: false },
    homepage: d.homepage && /^https?:\/\//i.test(d.homepage) ? d.homepage : null,
  };
}
