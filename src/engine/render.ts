import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { page, type Pictures, type Placed } from "./compose.ts";
import { need, TooLong, UserError } from "./errors.ts";
import { compose, MUSIC_RATE } from "./music.ts";
import { captions, RATE, sentences, spokenForm, srt, synthesize, timeWords, wav, type Cue, type Word } from "./speech.ts";
import { FORMATS, FPS, type Storyboard } from "./storyboard.ts";
import { BRAND_VOICES } from "./voices.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
export const CLI = path.join(ROOT, "node_modules/hyperframes/bin/hyperframes.mjs");
const FFMPEG = () => process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = () => process.env.FFPROBE_PATH || "ffprobe";
const LEAD = 0.3;
const TAIL = 0.45;
const GAP = 0.18;
const LOUD = -14;

/** One tool without a shell, with a time limit, and without the app's keys in its environment. */
function run(cmd: string, args: string[], o: { cwd: string; seconds: number; env?: Record<string, string>; onText?: (s: string) => void }) {
  return new Promise<{ out: string; err: string }>((ok, no) => {
    const keep = Object.fromEntries(["PATH", "Path", "SystemRoot", "SystemDrive", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "ProgramFiles", "ProgramFiles(x86)", "NUMBER_OF_PROCESSORS"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
    const child = spawn(cmd, args, { cwd: o.cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], env: { ...keep, ...o.env } as unknown as NodeJS.ProcessEnv });
    let [out, err, late] = ["", "", false];
    const timer = setTimeout(() => {
      late = true;
      // The renderer has browsers below it; ending only the parent would leave them running.
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true });
      else child.kill("SIGTERM");
    }, o.seconds * 1000);
    child.stdout.on("data", (d) => { out = (out + d).slice(-300_000); o.onText?.(String(d)); });
    child.stderr.on("data", (d) => { err = (err + d).slice(-60_000); });
    child.on("error", (e) => { clearTimeout(timer); no(e); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) return ok({ out, err });
      no(late ? new UserError(`Making the video took longer than ${o.seconds} seconds and was stopped`) : new Error(`${path.basename(cmd)} ended with ${code}: ${(err + out).slice(-1800)}`));
    });
  });
}

/** No telemetry, no network for the page, and Chrome's own sandbox stays on. */
export const rendererEnv = (): Record<string, string> => ({
  HYPERFRAMES_NO_TELEMETRY: "1", DO_NOT_TRACK: "1", HYPERFRAMES_SKIP_SKILLS: "1", PRODUCER_RESTRICT_PAGE_NETWORK: "true", HYPERFRAMES_CHROME_SANDBOX: process.env.CHROME_SANDBOX ?? "1",
  ...(process.env.HEADLESS_SHELL_PATH ? { PRODUCER_HEADLESS_SHELL_PATH: process.env.HEADLESS_SHELL_PATH } : {}),
  HYPERFRAMES_BROWSER_PATH: process.env.HEADLESS_SHELL_PATH ?? process.env.CHROME_PATH ?? "", HYPERFRAMES_FFMPEG_PATH: FFMPEG(), HYPERFRAMES_FFPROBE_PATH: FFPROBE(),
});

async function loudness(file: string, cwd: string) {
  const { err } = await run(FFMPEG(), ["-hide_banner", "-nostats", "-i", file, "-map", "0:a:0", "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"], { cwd, seconds: 60 });
  const end = err.slice(err.lastIndexOf("Summary:"));
  const read = (r: RegExp) => { const n = Number(r.exec(end)?.[1]); return Number.isFinite(n) ? n : -70; };
  return { lufs: read(/I:\s*(-?[\d.]+|-inf) LUFS/), peak: read(/Peak:\s*(-?[\d.]+|-inf) dBFS/) };
}

/** Width and height from a JPEG's own header. */
export function jpegSize(b: Buffer) {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
  throw new UserError("That picture couldn't be read");
}

/** How much the middle of the picture changes between two moments (0 to 255). */
async function change(video: string, from: number, to: number, cwd: string) {
  const grab = async (t: number, name: string) => { await run(FFMPEG(), ["-hide_banner", "-v", "error", "-y", "-ss", t.toFixed(2), "-i", video, "-frames:v", "1", "-vf", "crop=iw*0.8:ih*0.5,scale=160:90,format=gray", "-f", "rawvideo", name], { cwd, seconds: 30 }); return fs.readFileSync(path.join(cwd, name)); };
  const [x, y] = await Promise.all([grab(from, `f${from}.raw`), grab(to, `t${from}.raw`)]);
  return x.reduce((n, v, i) => n + Math.abs(v - y[i]), 0) / x.length;
}

type Spoken = { pcm: Int16Array; words: Word[] } | null;

/** Speaks every scene first: the real recordings decide how long each scene is. */
async function speak(board: Storyboard): Promise<{ spoken: Spoken[]; characters: number }> {
  let characters = 0;
  if (!board.voice) return { spoken: board.scenes.map(() => null), characters };
  const { voice } = BRAND_VOICES[board.voice];
  const spoken = await Promise.all(board.scenes.map(async ({ narration }): Promise<Spoken> => {
    const parts = sentences(narration);
    if (!parts.length) return null;
    const audio = await Promise.all(parts.map((p) => { const say = spokenForm(p); characters += [...say].length; return synthesize(say, voice); }));
    const gap = Math.round(GAP * RATE);
    const pcm = new Int16Array(audio.reduce((n, x) => n + x.length + gap, -gap));
    const words: Word[] = [];
    let at = 0;
    audio.forEach((x, i) => {
      pcm.set(x, at);
      words.push(...timeWords(parts[i], x).map((w) => ({ ...w, start: w.start + at / RATE, end: w.end + at / RATE })));
      at += x.length + gap;
    });
    return { pcm, words };
  }));
  return { spoken, characters };
}

const READ: Record<Storyboard["scenes"][number]["kind"], number> = { hook: 1.8, laptop: 3, cards: 3, phone: 2.8, outro: 2.6 };

/** Scenes last as long as their narration needs; what is left of the wanted length is shared out. */
export function place(board: Storyboard, spoken: (number | null)[]): Placed[] {
  const frames = board.duration * FPS;
  const min = board.scenes.map((s, i) => Math.ceil(Math.max(READ[s.kind], spoken[i] === null ? 0 : LEAD + spoken[i] + TAIL) * FPS));
  const sum = min.reduce((x, y) => x + y, 0);
  if (sum > frames) throw new TooLong(`The narration needs ${(sum / FPS).toFixed(1)} seconds but the video is ${board.duration} seconds long. Shorten the text or choose a longer video.`);
  const lengths = min.map((m) => m + Math.floor(((frames - sum) * m) / sum));
  lengths[lengths.length - 1] += frames - lengths.reduce((x, y) => x + y, 0);
  let at = 0;
  return board.scenes.map((scene, i) => { const start = at / FPS; at += lengths[i]; return { scene, start, length: lengths[i] / FPS }; });
}

export type Made = { video: string; thumbnail: string; subtitles: string | null; checks: { name: string; ok: boolean; value: string }[]; seconds: Record<string, number>; characters: number; bytes: number };

export async function makeVideo(board: Storyboard, media: string, out: string, onProgress: (percent: number, step: string) => void = () => {}): Promise<Made> {
  const [W, H] = FORMATS[board.format];
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "nvs-render-"));
  const seconds: Record<string, number> = {};
  let mark = performance.now();
  const lap = (name: string) => { seconds[name] = Math.round((performance.now() - mark) / 100) / 10; mark = performance.now(); };
  try {
    onProgress(2, "Recording the voice");
    const { spoken, characters } = await speak(board);
    lap("voice");
    const placed = place(board, spoken.map((s) => s && s.pcm.length / RATE));
    const total = board.duration;
    const words = spoken.flatMap((s, i) => s?.words.map((w) => ({ ...w, start: w.start + placed[i].start + LEAD, end: w.end + placed[i].start + LEAD })) ?? []);
    const cues: Cue[] = captions(words, board.format === "landscape" ? 8 : 5, board.format === "landscape" ? 48 : 30);

    // Picture
    fs.mkdirSync(path.join(work, "assets"));
    fs.copyFileSync(path.join(ROOT, "assets/fonts/outfit.woff2"), path.join(work, "assets/outfit.woff2"));
    const pictures: Pictures = {};
    for (const [kind, file] of [["laptop", "desktop.jpeg"], ["phone", "phone.jpeg"]] as const) if (board.scenes.some((s) => s.kind === kind)) {
      need(fs.existsSync(path.join(media, file)), `The storyboard shows a ${kind}, but there is no picture for it`);
      fs.copyFileSync(path.join(media, file), path.join(work, "assets", file));
      pictures[kind] = jpegSize(fs.readFileSync(path.join(media, file)));
    }
    fs.writeFileSync(path.join(work, "index.html"), page(board, placed, board.subtitles ? cues : [], total, pictures));
    onProgress(10, "Drawing the scenes");
    const picture = run(process.execPath, [CLI, "render", work, "-o", path.join(work, "picture.mp4"), "-f", String(FPS), "-q", "looks", "--refuse-outside-files", "--no-best-effort", "-w", process.env.RENDER_WORKERS ?? "2"], {
      cwd: work, seconds: 540,
      env: rendererEnv(),
      onText: (t) => { const p = [...t.matchAll(/(\d{1,3})%/g)].at(-1); if (p) onProgress(10 + Number(p[1]) * 0.75, "Drawing the scenes"); },
    });

    // Sound, made at the same time
    const sound = (async () => {
      const inputs: string[] = [];
      if (words.length) {
        const all = new Int16Array(total * RATE);
        spoken.forEach((s, i) => s && all.set(s.pcm, Math.round((placed[i].start + LEAD) * RATE)));
        fs.writeFileSync(path.join(work, "voice.wav"), wav([all], RATE));
        inputs.push("voice.wav");
      }
      if (board.music !== "none") {
        fs.writeFileSync(path.join(work, "music.wav"), wav(compose(total, placed.slice(1).map((p) => p.start)), MUSIC_RATE));
        inputs.push("music.wav");
      }
      if (!inputs.length) return false;
      const level = await Promise.all(inputs.map((f) => loudness(f, work)));
      const gain = (i: number, target: number) => `volume=${(target - level[i].lufs).toFixed(2)}dB`;
      const stereo = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo";
      const fade = `afade=t=in:d=0.2,afade=t=out:st=${total - 1.2}:d=1.2`;
      const back = board.music === "medium" ? -22 : -26;
      const graph = inputs.length === 2
        ? `[0:a]${stereo},${gain(0, -16)},asplit=2[say][key];[1:a]${stereo},${gain(1, back)},${fade}[bed];[bed][key]sidechaincompress=threshold=0.02:ratio=5:attack=25:release=450[low];[say][low]amix=inputs=2:normalize=0,atrim=0:${total}[mix]`
        : `[0:a]${stereo},${gain(0, -16)}${words.length ? "" : `,${fade}`},apad,atrim=0:${total}[mix]`;
      await run(FFMPEG(), ["-hide_banner", "-nostats", "-y", ...inputs.flatMap((f) => ["-i", f]), "-filter_complex", graph, "-map", "[mix]", "-c:a", "pcm_f32le", "mix.wav"], { cwd: work, seconds: 90 });
      return (await loudness("mix.wav", work)).lufs;
    })();
    // Both are awaited together, so a failure in one never leaves the other unhandled.
    const [drawn, heard] = await Promise.allSettled([picture, sound]);
    if (drawn.status === "rejected") throw drawn.reason;
    if (heard.status === "rejected") throw heard.reason;
    lap("render");

    onProgress(88, "Putting picture and sound together");
    fs.mkdirSync(out, { recursive: true });
    const video = path.join(out, "video.mp4");
    const master = heard.value === false ? [] : ["-i", "mix.wav", "-map", "0:v:0", "-map", "1:a:0", "-af", `volume=${(LOUD - heard.value).toFixed(2)}dB,alimiter=limit=0.8:attack=3:release=80:level=disabled,aresample=48000`, "-c:a", "aac", "-b:a", "192k"];
    await run(FFMPEG(), ["-hide_banner", "-nostats", "-y", "-i", "picture.mp4", ...master, "-c:v", "copy", "-map_metadata", "-1", "-t", String(total), "-movflags", "+faststart", video], { cwd: work, seconds: 90 });
    const thumbAt = placed[0].length - 0.4;
    const thumbnail = path.join(out, "thumbnail.jpg");
    await run(FFMPEG(), ["-hide_banner", "-y", "-ss", thumbAt.toFixed(2), "-i", video, "-frames:v", "1", "-q:v", "2", thumbnail], { cwd: work, seconds: 30 });
    const subtitles = cues.length ? path.join(out, "subtitles.srt") : null;
    if (subtitles) fs.writeFileSync(subtitles, srt(cues));

    // The finished file is measured; the steps above are not simply believed.
    const [probe, level] = await Promise.all([
      run(FFPROBE(), ["-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", video], { cwd: work, seconds: 60 }),
      heard.value === false ? null : loudness(video, work),
    ]);
    const info = JSON.parse(probe.out) as { streams: Record<string, string>[]; format: { duration: string } };
    const v = info.streams.find((s) => s.codec_type === "video");
    const checks = [
      { name: "Size", ok: Number(v?.width) === W && Number(v?.height) === H, value: `${v?.width}x${v?.height}` },
      { name: "Frames", ok: Number(v?.nb_read_frames) === total * FPS && v?.avg_frame_rate === `${FPS}/1`, value: `${v?.nb_read_frames} at ${v?.avg_frame_rate}` },
      { name: "Format", ok: v?.codec_name === "h264" && v?.pix_fmt === "yuv420p", value: `${v?.codec_name} ${v?.pix_fmt}` },
      { name: "Length", ok: Math.abs(Number(info.format.duration) - total) < 0.1, value: `${info.format.duration}s` },
      ...(level ? [{ name: "Loudness", ok: Math.abs(level.lufs - LOUD) < 2, value: `${level.lufs} LUFS` }, { name: "No clipping", ok: level.peak <= -0.5, value: `${level.peak} dBTP` }] : []),
    ];
    for (const p of placed) if ((p.scene.kind === "laptop" && p.scene.scrollTo >= 0.1) || p.scene.kind === "phone") {
      const kind = p.scene.kind;
      const screen = kind === "laptop" ? 16 / 10 : 390 / 800;
      // A page that fits the screen has nothing to scroll.
      if (pictures[kind]!.height * screen < pictures[kind]!.width * 1.3) continue;
      const moved = await change(video, p.start + 1.2, p.start + p.length - 0.3, work);
      checks.push({ name: `Website scrolls (${kind})`, ok: moved > 2.5, value: moved.toFixed(1) });
    }
    lap("finish");
    const bad = checks.filter((c) => !c.ok);
    need(!bad.length, `The finished video didn't pass: ${bad.map((c) => `${c.name} (${c.value})`).join(", ")}`);
    onProgress(100, "Ready");
    return { video, thumbnail, subtitles, checks, seconds, characters, bytes: fs.statSync(video).size };
  } finally {
    if (process.env.KEEP_WORK) console.log("work folder:", work);
    else fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
}
