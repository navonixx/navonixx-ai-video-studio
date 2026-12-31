import { handle, json } from "../../../lib/http.ts";
import { me } from "../../../lib/me.ts";

export const GET = (req: Request) => handle(req, async (w) => json(await me(w)));
