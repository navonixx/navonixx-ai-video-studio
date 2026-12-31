import fs from "node:fs";
import path from "node:path";
import { captureSite } from "../src/engine/site.ts";

const [url, out = "output/site"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const t = Date.now();
const facts = await captureSite(url, out);
fs.writeFileSync(path.join(out, "site.json"), JSON.stringify(facts, null, 2));
console.log(JSON.stringify({ seconds: (Date.now() - t) / 1000, ...facts, text: `${facts.text.length} characters` }, null, 1));
