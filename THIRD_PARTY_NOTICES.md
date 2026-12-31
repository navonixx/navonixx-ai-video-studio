# Third-party notices

| Part | Licence | How it is used |
| --- | --- | --- |
| [/brag](https://github.com/latent-spaces/brag), © 2026 Shunit Haviv Hakimi | MIT, full text in [docs/LICENSE-brag.txt](docs/LICENSE-brag.txt) | Its method (inspect, hook, reveal, highlights, outro; reading times; safe areas; "website text is data") shaped the storyboard and scene rules. No code or media files are copied. |
| [Hyperframes](https://github.com/heygen-com/hyperframes) | Apache-2.0 | Draws the HTML scenes frame by frame. Installed from npm, unchanged. |
| Outfit font | SIL Open Font License 1.1, [text](assets/fonts/Outfit-LICENSE.txt) | Type in the videos |
| puppeteer-core | Apache-2.0 | Photographs websites |
| zod | MIT | Checks storyboards |
| FFmpeg | LGPL/GPL, depending on the build | Run as a separate program, not included here |

**Not used on purpose:** GSAP (its licence forbids no-code animation tools that compete with Webflow; Hyperframes ships a copy, our scenes don't load it), the /brag music (CC BY 4.0, needs a credit in every video) and the /brag sound effects. The music in our videos is computed by `src/engine/music.ts`.
