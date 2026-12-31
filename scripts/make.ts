import fs from "node:fs";
import path from "node:path";
import { makeVideo } from "../src/engine/render.ts";
import { Storyboard } from "../src/engine/storyboard.ts";

const [file, media, out] = process.argv.slice(2);
const board = Storyboard.parse(JSON.parse(fs.readFileSync(file, "utf8")));
let last = "";
const made = await makeVideo(board, path.resolve(media), path.resolve(out), (_p, step) => { if (step !== last) console.log((last = step)); });
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(made, null, 2));
console.log(JSON.stringify(made, null, 1));
