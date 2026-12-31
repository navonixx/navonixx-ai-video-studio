import fs from "node:fs";
import path from "node:path";
import { TooLong } from "../src/engine/errors.ts";
import { readRepository } from "../src/engine/github.ts";
import { makeVideo } from "../src/engine/render.ts";
import { captureSite } from "../src/engine/site.ts";
import { sourceOfSite, writeStoryboard, type Source, type Wish } from "../src/engine/write.ts";

/** Link to finished video: create.ts <website or GitHub link> <folder> [format] [seconds] [voice] ["wishes"] */
const [link, out, format = "vertical", seconds = "20", voice = "navonixx", instructions] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const t = performance.now();
const clock = () => `${((performance.now() - t) / 1000).toFixed(1)}s`;
const src: Source = link.includes("github.com/") ? (await readRepository(link)).source : sourceOfSite(await captureSite(link, out));
console.log(clock(), "read", src.address);
const wish: Wish = { format: format as Wish["format"], duration: Number(seconds) as Wish["duration"], voice: voice as Wish["voice"], instructions };
let usd = 0;
for (let round = 1; ; round++) {
  const w = await writeStoryboard(src, wish, { shorter: round === 1 ? 1 : 0.8 });
  usd += w.usd;
  console.log(clock(), `written by ${w.model} in ${w.tries} tries, $${w.usd.toFixed(4)}`);
  for (const s of w.board.scenes) console.log(`   ${s.kind}: ${s.headline}${"items" in s ? ` [${s.items.join(" / ")}]` : ""} | "${s.narration}"`);
  fs.writeFileSync(path.join(out, "storyboard.json"), JSON.stringify(w.board, null, 2));
  fs.writeFileSync(path.join(out, "caption.txt"), `${w.caption}\n\n${w.hashtags.join(" ")}\n`);
  try {
    const made = await makeVideo(w.board, path.resolve(out), path.resolve(out));
    const voiceUsd = (made.characters * 30) / 1e6;
    fs.writeFileSync(path.join(out, "report.json"), JSON.stringify({ ...made, usd: { ai: usd, voice: voiceUsd } }, null, 2));
    console.log(clock(), "video ready |", made.checks.map((c) => `${c.name} ${c.ok ? "ok" : "FAILED"} (${c.value})`).join(", "), `| AI $${usd.toFixed(4)} voice $${voiceUsd.toFixed(4)}`, JSON.stringify(made.seconds));
    break;
  } catch (e) {
    if (!(e instanceof TooLong) || round > 1) throw e;
    console.log(clock(), "the voice needs longer than expected; writing a shorter text");
  }
}
