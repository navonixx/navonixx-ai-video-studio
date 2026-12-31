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

## Cost of one 20-second video (estimate, not billed yet)

| Part | Basis | US$ |
| --- | --- | --- |
| Voice | 237 characters measured, $30 per million; first million a month is free | 0.007 |
| Drawing | Assumes 4 vCPU and 8 GiB for 120 s on Cloud Run Jobs ($0.000018 and $0.000002 per second); 240,000 vCPU-seconds a month are free | 0.011 |
| Gemini | Assumes 15,000 tokens in and 4,000 out on 3.5 Flash-Lite ($0.30 and $2.50 per million) | 0.015 |
| **Total** | | **about 0.03** |

The last two rows must be replaced by measurements in phases 3 and 8. Singapore is a Tier 2 region, so drawing may cost more there.

## Phases

1. **Audit** - done, except what needs access to Google Cloud: remaining credit, its end date, enabled services.
2. **Proof of concept** - done: website in, checked MP4, SRT and thumbnail out, in three formats.
3. **Gemini** - storyboard from the site facts, with the same checks. Needs access to Vertex AI.
4. **Voice** - mostly done early; preview and script editing come with the app.
5. **App** - Next.js, Firestore, sign-in, roles, projects, render queue.
6. **Editor** - timeline, templates, brand kits, single-scene changes, uploads.
7. **Connections** - Social Studio (drafts; explicitly chosen accounts only), newsletter, REST API, MCP server.
8. **Hardening** - load, cost and security tests, limits, emergency stop.
9. **Deployment** - after approval.

## Deployment idea

Cloud Run for the app, Cloud Run Jobs for drawing (no public address, own service account that can only read its job and write its result), Cloud Storage with signed links and automatic clean-up, Cloud Tasks for the queue. Hard daily and monthly limits live in the app because budget alerts don't stop spending. On Linux containers Chrome's sandbox needs a check before any stranger's input is drawn.
