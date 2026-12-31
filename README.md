# Navonixx AI Video Studio

Turns a website into a short promotional video with a brand voice, music, subtitles and a thumbnail.

**Status: live as a free public tool.** Anyone can turn a website, a public GitHub repository or a description into a video and watch it without signing up. To download it they add an email and confirm it with a code; subscribers to the email list get more free videos. The owner signs in at `/login` and sees all videos, the funnel and the people. See [docs/PLAN.md](docs/PLAN.md).

## Try it

Needs Node.js 22.19+, FFmpeg and Chrome. Copy `.env.example` to `.env.local` and fill it in.

```bash
npm ci --ignore-scripts
gcloud auth application-default login
node --env-file=.env.local scripts/create.ts https://www.navonixx.com output/first vertical 20 navonixx
```

Results: `video.mp4`, `subtitles.srt`, `thumbnail.jpg`, `caption.txt`, `storyboard.json`, and `report.json` with the checks and the cost. The steps also run one by one: `analyze.ts` (read a site), `write.ts` (storyboard), `make.ts` (video from a storyboard, also a handwritten one).

## The web app

```bash
npm run dev       # http://localhost:3300, sign in with STUDIO_ADMIN_PASSWORD
PROJECT_ID=my-project DOMAIN=promo.example.com bash scripts/deploy.sh
```

On your computer it stores everything in `.data/`. On Google Cloud it uses its own Firestore database, a private bucket and a Cloud Run job that makes one video and stops. `scripts/try.ts` uses a running app as the owner, `scripts/funnel.ts` a local one as a visitor; both make a real video.

Limits (`VIDEOS_PER_DAY`, `VIDEOS_PER_MONTH`, `AI_DAILY_USD`) are counted in the database and refuse work when reached. `AI_STOP=1` stops all new videos.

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
| `src/worker.ts` | Makes one video from its database entry, then stops |
| `src/lib/videos.ts` | What may be asked for, limits, starting and deleting |
| `src/lib/store.ts`, `files.ts`, `runner.ts` | Database, private files and job start: Google Cloud or your computer |
| `src/lib/auth.ts` | Who is asking: owner (password), person (confirmed email) or visitor (cookie) |
| `src/lib/people.ts` | Free videos for each person, sign-in codes, subscribing |
| `src/lib/stats.ts` | Daily totals of the funnel; no addresses stored |
| `src/lib/site-mail.ts` | Signed requests to navonixx.com, which sends the emails and keeps the list |
