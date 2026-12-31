import assert from "node:assert/strict";
import { test } from "node:test";
import { contrast, page } from "../src/engine/compose.ts";
import { place } from "../src/engine/render.ts";
import { captions, RATE, spokenForm, srt, timeWords } from "../src/engine/speech.ts";
import { FPS, Storyboard } from "../src/engine/storyboard.ts";
import { BRAND_VOICES } from "../src/engine/voices.ts";

const board = (over = {}) => Storyboard.parse({
  title: "T", format: "vertical", duration: 15, voice: "navonixx", colors: { background: "#f5f5f7", text: "#1d1d1f", accent: "#0055ea" },
  scenes: [{ kind: "hook", headline: "Hello" }, { kind: "cards", headline: "Two", items: ["a", "b"] }, { kind: "outro", headline: "Bye", button: "Go", address: "a.com" }], ...over,
});

test("the brand voices are exactly the approved ones", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(BRAND_VOICES).map(([k, v]) => [k, v.voice.replace("en-US-Chirp3-HD-", "")])), { navonixx: "Alnilam", "ethan-alderwell": "Orus", navocode: "Enceladus", roninverse: "Charon", "ai-hunt-daily": "Charon", "olivia-bennett": "Aoede" });
});
test("scenes fill the wanted length exactly, on whole frames, and fit their narration", () => {
  for (const duration of [15, 20, 30, 60]) {
    const speech = [2.2, null, 3.1];
    const p = place(board({ duration }), speech);
    assert.equal(p.reduce((n, x) => n + Math.round(x.length * FPS), 0), duration * FPS);
    p.forEach((x, i) => { assert.ok(x.length >= (speech[i] ?? 0) + 0.7); if (i) assert.ok(Math.abs(x.start - p[i - 1].start - p[i - 1].length) < 1e-9); });
  }
});
test("narration that is too long is refused, never cut off", () => {
  assert.throws(() => place(board(), [9, 9, 9]), /Shorten the text/);
});
test("hostile text stays text", () => {
  const evil = `"><script>x()</script><img src=x onerror=x()>`;
  const b = board({ title: evil, scenes: [{ kind: "hook", headline: evil, kicker: "' onload='x" }, { kind: "outro", headline: "a", button: "b", address: evil }] });
  const html = page(b, place(b, [null, null]), [{ start: 0, end: 1, text: evil }], 15);
  assert.equal(html.match(/<script/g)?.length, 1);
  assert.doesNotMatch(html, /<img src=x|onload='x/);
});
test("a storyboard can't carry extra fields, code in colours, or unknown voices", () => {
  assert.throws(() => board({ html: "<b>" }));
  assert.throws(() => board({ voice: "someone-else" }));
  assert.throws(() => board({ colors: { background: "red;}</style>", text: "#000000", accent: "#000000" } }));
});
test("captions show the written text and never overlap", () => {
  assert.equal(spokenForm("AI at navonixx.com."), "A.I. at navonixx dot com.");
  const pcm = Int16Array.from({ length: RATE * 3 }, (_, i) => (i > RATE * 1.4 && i < RATE * 1.7 ? 0 : 8000 * Math.sin(i / 9)));
  const w = timeWords("Hello there my friend, this is navonixx.com.", pcm);
  const c = captions(w, 5, 30);
  assert.equal(c.map((x) => x.text).join(" "), "Hello there my friend, this is navonixx.com.");
  c.forEach((x, i) => { assert.ok(x.end > x.start); if (i) assert.ok(x.start >= c[i - 1].end - 1e-9); });
  assert.ok(c.at(-1)!.end <= 3.25);
  assert.match(srt(c), /^1\n00:00:00,\d{3} --> /);
});
test("the scroll distance doesn't depend on when a picture loads", () => {
  const b = board({ scenes: [{ kind: "laptop", headline: "a" }, { kind: "phone", headline: "b" }] });
  const html = page(b, place(b, [null, null]), [], 15, { laptop: { width: 1800, height: 5250 }, phone: { width: 780, height: 4800 } });
  assert.match(html, /<img width="1800" height="5250" src="assets\/desktop/);
  assert.match(html, /<img width="780" height="4800" src="assets\/phone/);
});
test("contrast", () => assert.equal(Math.round(contrast("#ffffff", "#000000")), 21));
