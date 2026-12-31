# Navonixx AI Video Studio

Turns a website into a short promotional video with a brand voice, music, subtitles and a thumbnail.

**Status: proof of concept.** The engine works from the command line. Give it a website or a public GitHub repository and it writes, speaks and draws the video. There is no web app yet. See [docs/PLAN.md](docs/PLAN.md).

## Try it

Needs Node.js 22.19+, FFmpeg and Chrome. Copy `.env.example` to `.env.local` and fill it in.

```bash
npm ci --ignore-scripts
gcloud auth application-default login
node --env-file=.env.local scripts/create.ts https://www.navonixx.com output/first vertical 20 navonixx
```

Results: `video.mp4`, `subtitles.srt`, `thumbnail.jpg`, `caption.txt`, `storyboard.json`, and `report.json` with the checks and the cost. The steps also run one by one: `analyze.ts` (read a site), `write.ts` (storyboard), `make.ts` (video from a storyboard, also a handwritten one).

## Test

```bash
npm run typecheck
npm test          # needs .env.local; draws two tiny videos and asks Gemini a few questions (about 2 cents); LIVE=0 skips Gemini
```

## How it is built

| File | Job |
| --- | --- |
| `src/engine/net.ts` | Proxy that lets the browser reach public addresses only |
| `src/engine/site.ts` | Opens a website and collects text, colours and two pictures |
| `src/engine/github.ts` | Reads a public repository through GitHub's API |
| `src/engine/gemini.ts` | Gemini on Vertex AI: prices, daily limit, emergency stop, cache |
| `src/engine/write.ts` | Writes the storyboard, checks it, has its claims checked against the source |
| `src/engine/storyboard.ts` | The only thing an AI may write: checked data, never code |
| `src/engine/voices.ts` | The fixed brand voices |
| `src/engine/speech.ts` | Google voice, word timing, captions, SRT |
| `src/engine/music.ts` | Original music |
| `src/engine/compose.ts` | Storyboard to animated HTML |
| `src/engine/render.ts` | Draws, mixes, ducks the music, measures the result |
