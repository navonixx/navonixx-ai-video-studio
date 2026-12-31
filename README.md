# Navonixx AI Video Studio

Turns a website into a short promotional video with a brand voice, music, subtitles and a thumbnail.

**Status: proof of concept.** The engine works from the command line. There is no web app yet, and the storyboard is still written by hand; the AI step comes next. See [docs/PLAN.md](docs/PLAN.md).

## Try it

Needs Node.js 22.19+, FFmpeg and Chrome. Copy `.env.example` to `.env.local` and fill it in.

```bash
npm ci --ignore-scripts
node --env-file=.env.local scripts/analyze.ts https://www.navonixx.com output/site
node --env-file=.env.local scripts/make.ts examples/navonixx-vertical.json output/site output/vertical
```

The second command photographs the site and reads its text and colours. The third speaks, draws, mixes and checks the video. Results: `video.mp4`, `subtitles.srt`, `thumbnail.jpg`, `report.json`.

## Test

```bash
npm run typecheck
npm test          # needs .env.local; draws two tiny videos, no Google charges
```

## How it is built

| File | Job |
| --- | --- |
| `src/engine/net.ts` | Proxy that lets the browser reach public addresses only |
| `src/engine/site.ts` | Opens a website and collects text, colours and two pictures |
| `src/engine/storyboard.ts` | The only thing an AI may write: checked data, never code |
| `src/engine/voices.ts` | The fixed brand voices |
| `src/engine/speech.ts` | Google voice, word timing, captions, SRT |
| `src/engine/music.ts` | Original music |
| `src/engine/compose.ts` | Storyboard to animated HTML |
| `src/engine/render.ts` | Draws, mixes, ducks the music, measures the result |
