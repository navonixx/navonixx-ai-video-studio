# Audit and plan (31 December 2026)

## What /brag is

A set of instructions for a coding agent, not an application. It has no server, interface, accounts or API; the only program in it is a music analysis script. An agent reads a project, writes a plan, and Hyperframes draws the video. `/brag-slim` drops Hyperframes and lets the model write everything.

So there is little code to convert. We reuse its method and Hyperframes, and build the rest.

| Finding | Decision |
| --- | --- |
| The agent writes free HTML and JavaScript for each video | Not for a public tool. Our AI fills a checked storyboard; our own code draws it. |
| Hyperframes usually animates with GSAP, whose licence forbids no-code animation tools that compete with Webflow | Native browser animations instead. No GSAP in our scenes. |
| Bundled music is CC BY 4.0 and needs a credit | Own computed music |
| Narration uses Kokoro | Google Chirp 3 HD with the fixed brand voices |
| Hyperframes sends usage data and lets pages use the network by default | Both switched off; the network lock has a test |
| Hyperframes releases almost daily | Version pinned; upgrades only after the tests pass |

## Existing systems

| System | Reuse |
| --- | --- |
| Social Studio (Next.js, Cloud Run, Firestore, Cloud Storage) | Same stack, sign-in style and MCP pattern. Connected through its MCP tools `add_media`, `create_post`, `publish_post`; its code stays untouched. |
| Voice Studio inside it | Voice assignments and mixing recipe |
| Mail Studio and the website's opt-in signup | Newsletter consent |

## Measured in the proof of concept

On a 4-core Windows PC, with the live navonixx.com as the source: reading the site takes about 5 seconds, a 20-second Full HD video about 1 minute. See `report.json` next to each video.

## Gemini, measured

| Model | Result on the same website |
| --- | --- |
| 3.5 Flash (chosen for writing and the fact check) | Good text; about 5 seconds with a fact check |
| 3.8 Flash | Good text, cheaper output, but took 52 and 92 seconds in two runs |
| 3.5 Flash-Lite | Fast and cheapest, flatter text |

All three made up claims at times ("24/7", "fast", "high-performing"). So every draft passes fixed rules (numbers, big claims, order, length) and then a second look that compares it with the source; at most three corrections, then an error. Models are never asked for decimal numbers: one got stuck writing zeros.

The second look first used 3.5 Flash-Lite. It compared words instead of meaning: about half of the scripts for one website were refused, for things like "Need a stronger online presence?". With 3.5 Flash and clearer rules 10 of 10 scripts passed, in one or two tries, for about $0.019 each. A test plants seven false claims that must be caught and three honest lines that must pass.

## Cost of one 20-second video (list prices; not compared with a bill yet)

| Part | Basis | US$ |
| --- | --- | --- |
| Voice | About 190 to 240 characters measured, $30 per million; first million a month is free | 0.007 |
| Drawing | Assumes 4 vCPU and 8 GiB for 120 s on Cloud Run Jobs ($0.000018 and $0.000002 per second); 240,000 vCPU-seconds a month are free | 0.011 |
| Gemini | Measured: 0.009 to 0.033, depending on corrections | 0.019 |
| **Total** | | **about 0.03** |

The drawing row must be replaced by a measurement in phase 8. Singapore is a Tier 2 region, so drawing may cost more there.

## Phases

1. **Audit** - done, except the remaining credit and its end date, which only the billing page shows.
2. **Proof of concept** - done: website in, checked MP4, SRT and thumbnail out, in three formats.
3. **Gemini** - done: websites, public repositories and plain descriptions become checked storyboards, captions and hashtags.
4. **Voice** - mostly done early; preview and script editing come with the app.
5. **App** - first version live for the owner: sign-in, videos with live progress, downloads, script editing, limits, usage. Public since 2026-12-31: one free video without an email, 1 a month with an email, 3 a month for subscribers. Still to do: subscriptions, projects.
6. **Editor** - timeline, templates, brand kits, single-scene changes, uploads.
7. **Connections** - Social Studio (drafts; explicitly chosen accounts only), newsletter, REST API, MCP server.
8. **Hardening** - load, cost and security tests, limits, emergency stop.
9. **Deployment** - first version live; `scripts/deploy.sh`. Subscriptions come later.

## Deployment

Cloud Run for the app, Cloud Run Jobs for drawing (no public address, own service account that can only read its job and write its result), Cloud Storage with signed links, Hard daily and monthly limits live in the app because budget alerts don't stop spending.
