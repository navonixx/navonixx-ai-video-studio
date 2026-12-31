import { handle, json } from "../../../lib/http.ts";
import type { Person } from "../../../lib/people.ts";
import type { Day } from "../../../lib/stats.ts";
import { newest } from "../../../lib/store.ts";
import { forget, usage } from "../../../lib/videos.ts";

export const GET = (req: Request) => handle(req, async () => { const [days, people, use] = await Promise.all([newest<Day>("stats", 90), newest<Person>("people", 500), usage()]); return json({ days, people, usage: use }); }, "owner");
export const DELETE = (req: Request) => handle(req, async () => { await forget(new URL(req.url).searchParams.get("person") ?? ""); return json({ ok: true }); }, "owner");
