import { FORMATS, type Scene, type Storyboard } from "./storyboard.ts";
import type { Cue } from "./speech.ts";

/**
 * Storyboard -> one HTML page. Every visible thing is a function of time: paused browser animations (WAAPI) that the
 * renderer, or our own preview, moves to the wanted moment. GSAP is deliberately not used: its licence forbids tools
 * that let people build animations without code.
 */
export type Placed = { scene: Scene; start: number; length: number };

export type Pictures = Partial<Record<"laptop" | "phone", { width: number; height: number }>>;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const luminance = (hex: string) => channels(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const readableOn = (hex: string) => (contrast(hex, "#ffffff") >= contrast(hex, "#0b0d12") ? "#ffffff" : "#0b0d12");

/** kind, delay inside the scene, length */
const a = (kind: string, at: number, d = 0.6) => `data-a="${kind}" data-at="${at.toFixed(3)}" data-d="${d.toFixed(3)}"`;
/** A headline arrives word by word, each out of its own mask. */
const words = (s: string, at: number, step = 0.055) => s.split(/\s+/).map((w, i) => `<span class="m"><span class="w" ${a("up", at + i * step, 0.65)}>${esc(w)}</span></span>`).join(" ");

function body({ scene: s, length }: Placed, id: string, pictures: Pictures) {
  // The size is written into the page: the scroll distance must be right even before the picture has loaded.
  const size = (k: "laptop" | "phone") => `width="${pictures[k]?.width ?? 1}" height="${pictures[k]?.height ?? 1}"`;
  switch (s.kind) {
    case "hook":
      return `<div class="mid">${s.kicker ? `<p class="kick" ${a("rise", 0.05, 0.5)}><i></i>${esc(s.kicker)}</p>` : ""}<h1>${words(s.headline, 0.15)}</h1><div class="rule" ${a("grow", 0.55, 0.8)}></div></div>`;
    case "laptop":
      return `<div class="split wide"><h2>${words(s.headline, 0.1)}</h2><div class="stage"><div class="laptop" ${a("tilt", 0.1, 1.1)}><div class="lid"><div class="screen"><img ${size("laptop")} src="assets/desktop.jpeg" alt="" data-a="pan" data-at="0.9" data-d="${Math.max(1, length - 1.3).toFixed(3)}" data-to="${s.scrollTo}"></div></div><div class="deck"></div></div></div></div>`;
    case "cards": {
      const step = Math.min(0.5, (length * 0.45) / s.items.length);
      return `<div class="mid"><h2>${words(s.headline, 0.05)}</h2><ul class="cards n${s.items.length}">${s.items.map((t, i) => `<li ${a("pop", 0.45 + i * step, 0.55)}><b>${String(i + 1).padStart(2, "0")}</b><span>${esc(t)}</span></li>`).join("")}</ul></div>`;
    }
    case "phone":
      return `<div class="split"><div class="say"><h2>${words(s.headline, 0.15)}</h2>${s.body ? `<p class="lead" ${a("rise", 0.6)}>${esc(s.body)}</p>` : ""}</div><div class="stage"><div class="phone" ${a("swing", 0.05, 1.1)}><div class="screen"><img ${size("phone")} src="assets/phone.jpeg" alt="" data-a="pan" data-at="1" data-d="${Math.max(1, length - 1.4).toFixed(3)}" data-to="0.45"></div></div></div></div>`;
    case "outro":
      return `<div class="mid"><h1 id="${id}-h">${words(s.headline, 0.1)}</h1><p class="btn" ${a("pop", 0.7, 0.6)}>${esc(s.button)}</p><p class="addr" ${a("rise", 1.0)}>${esc(s.address)}</p></div>`;
  }
}

export function page(board: Storyboard, placed: Placed[], cues: Cue[], total: number, pictures: Pictures = {}) {
  const [W, H] = FORMATS[board.format];
  const { background, text, accent } = board.colors;
  const tall = H > W;
  const shade = luminance(background) < 0.2;
  // An accent that can't be read on the background is only used for surfaces, never for text.
  const accentText = contrast(accent, background) >= 4.5 ? accent : text;
  const clip = (id: string, cls: string, start: number, length: number, z: number, inner: string) => `<section id="${id}" class="clip ${cls}" data-start="${start.toFixed(3)}" data-duration="${length.toFixed(3)}" data-track-index="${z}" style="z-index:${z}">${inner}</section>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(board.title)}</title>
<style>
@font-face{font-family:"Outfit";src:url("assets/outfit.woff2") format("woff2");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${background}}
#root{position:absolute;inset:0;overflow:hidden;font-family:"Outfit";color:${text};background:${background}}
#bg{position:absolute;inset:0;overflow:hidden}
#bg i{position:absolute;border-radius:50%;background:radial-gradient(closest-side,${accent}${shade ? "66" : "3d"},${accent}00)}
#bg i:nth-child(1){width:1500px;height:1500px;left:${W - 900}px;top:-700px}#bg i:nth-child(2){width:1300px;height:1300px;left:-600px;top:${H - 750}px}
.clip{position:absolute;inset:0}
.in{position:absolute;inset:0;padding:${tall ? "250px 84px 530px" : board.format === "square" ? "70px 70px 170px" : "80px 130px 160px"}}
.mid{height:100%;display:flex;flex-direction:column;justify-content:center;align-items:${tall ? "flex-start" : "center"};text-align:${tall ? "left" : "center"};gap:${tall ? 44 : 38}px}
.split{height:100%;display:flex;gap:${tall ? 60 : 90}px;align-items:center;flex-direction:${W > H ? "row" : "column"}}
.split.wide{flex-direction:column;gap:${tall ? 80 : 34}px;justify-content:center;text-align:${tall ? "left" : "center"}}.split.wide h2{width:100%}
.split:not(.wide){justify-content:center}.split:not(.wide) .stage{flex:none;width:auto;padding:0 60px}
.split .say{flex:${W > H ? "0 1 860px" : "none"};width:100%;display:flex;flex-direction:column;gap:28px}
h1{font-weight:700;font-size:${tall ? 136 : board.format === "square" ? 108 : 138}px;line-height:1.04;letter-spacing:-.03em;text-wrap:balance;max-width:1500px}
h2{font-weight:650;font-size:${tall ? 96 : board.format === "square" ? 66 : 80}px;line-height:1.08;letter-spacing:-.025em;text-wrap:balance}
.lead{font-size:${tall ? 46 : 40}px;line-height:1.35;font-weight:400;opacity:1;max-width:900px}
.m{display:inline-block;overflow:hidden;padding:.06em .04em .16em;margin:-.06em -.04em -.16em;vertical-align:top}.w{display:inline-block}
.kick{display:flex;align-items:center;gap:20px;font-size:${tall ? 40 : 34}px;font-weight:600;color:${accentText}}.kick i{width:18px;height:18px;border-radius:50%;background:${accent}}
.rule{width:220px;height:12px;border-radius:6px;background:${accent};transform-origin:${tall ? "0" : "50%"} 50%}
.stage{perspective:2200px;display:flex;justify-content:center;align-items:center;width:100%;${W > H ? "flex:1;" : ""}min-height:0}
.split.wide .stage{flex:none}
.laptop{width:${tall ? 930 : board.format === "square" ? 860 : 980}px}
.lid{background:#15171c;border-radius:26px 26px 0 0;padding:18px 18px 20px;box-shadow:0 0 0 2px #3a3e47 inset,0 60px 120px ${shade ? "#000a" : "#0b132b3d"}}
.lid .screen{aspect-ratio:16/10;overflow:hidden;border-radius:10px;background:#fff}
.screen img{display:block;width:100%;height:auto;will-change:transform}
.deck{height:24px;margin:0 -56px;border-radius:4px 4px 22px 22px;background:linear-gradient(#d9dce3,#8b909c)}
.phone{width:${tall ? 364 : board.format === "square" ? 300 : 372}px;padding:14px;border-radius:62px;background:#15171c;box-shadow:0 0 0 2px #444954 inset,0 60px 120px ${shade ? "#000a" : "#0b132b47"}}
.phone .screen{aspect-ratio:390/${tall ? 760 : 800};overflow:hidden;border-radius:49px;background:#fff}
.cards{list-style:none;display:grid;gap:${tall ? 24 : 28}px;width:100%;grid-template-columns:repeat(${W > H ? 3 : tall ? 1 : 2},1fr);text-align:left}${W > H ? ".cards.n2,.cards.n4{grid-template-columns:1fr 1fr}" : tall ? "" : ".cards li:last-child:nth-child(odd){grid-column:span 2}"}
.cards li{display:flex;${tall ? "align-items:center;" : "flex-direction:column;"}gap:${tall ? 30 : 16}px;padding:${tall ? "32px 38px" : "34px 38px"};border-radius:28px;background:${shade ? "#ffffff14" : "#ffffff"};box-shadow:0 0 0 2px ${shade ? "#ffffff24" : "#0b132b14"} inset${shade ? "" : ",0 24px 60px #0b132b14"}}
.cards b{font-size:30px;font-weight:700;color:${contrast(accent, shade ? background : "#ffffff") >= 4.5 ? accent : text}}.cards span{font-size:${tall ? 50 : 44}px;font-weight:600;letter-spacing:-.015em;line-height:1.12}
.btn{align-self:${tall ? "flex-start" : "center"};padding:30px 64px;border-radius:99px;background:${accent};color:${readableOn(accent)};font-size:${tall ? 54 : 48}px;font-weight:650}
.addr{font-size:${tall ? 48 : 42}px;font-weight:500}
.cue{display:flex;align-items:flex-end;justify-content:center;padding:0 ${tall ? 90 : 160}px ${tall ? 400 : 56}px}
.cue span{background:#0b0d12;color:#fff;font-size:${tall ? 52 : 40}px;font-weight:600;line-height:1.2;padding:14px 30px 16px;border-radius:18px;text-align:center}
</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="${total.toFixed(3)}" data-width="${W}" data-height="${H}" data-no-timeline>
<div id="bg"><i data-drift="1"></i><i data-drift="-1"></i></div>
${placed.map((p, i) => clip(`s${i}`, "scene", p.start, p.length, 2, `<div class="in">${body(p, `s${i}`, pictures)}</div>`)).join("\n")}
${cues.map((c, i) => clip(`c${i}`, "cue", c.start, c.end - c.start, 9, `<span>${esc(c.text)}</span>`)).join("\n")}
</div>
<script>
(() => {
  const OUT = "cubic-bezier(.16,1,.3,1)", total = ${total.toFixed(3)};
  const K = {
    up: [{ transform: "translateY(118%)" }, { transform: "none" }],
    rise: [{ opacity: 0, transform: "translateY(46px)" }, { opacity: 1, transform: "none" }],
    pop: [{ opacity: 0, transform: "translateY(70px) scale(.9)" }, { opacity: 1, transform: "none" }],
    grow: [{ transform: "scaleX(0)" }, { transform: "none" }],
    tilt: [{ opacity: 0, transform: "translateY(260px) rotateX(38deg) scale(.86)" }, { opacity: 1, transform: "rotateX(0) scale(1)" }],
    swing: [{ opacity: 0, transform: "translateX(240px) rotateY(-42deg) rotateZ(6deg)" }, { opacity: 1, transform: "rotateY(-9deg) rotateZ(1.5deg)" }],
  };
  const run = (el, frames, at, d, easing) => el.animate(frames, { delay: at * 1000, duration: d * 1000, easing, fill: "both" }).pause();
  const start = () => {
    for (const s of document.querySelectorAll(".scene")) {
      const t0 = +s.dataset.start, len = +s.dataset.duration, last = t0 + len > total - 0.05;
      for (const el of s.querySelectorAll("[data-a]")) {
        const at = t0 + Math.max(0, +el.dataset.at - 0.1), d = +el.dataset.d;
        if (el.dataset.a === "pan") {
          const room = Math.max(0, el.offsetHeight - el.parentElement.clientHeight);
          run(el, [{ transform: "translateY(0)" }, { transform: "translateY(-" + Math.round(room * +el.dataset.to) + "px)" }], at, d, "cubic-bezier(.45,0,.25,1)");
        } else run(el, K[el.dataset.a], at, d, OUT);
      }
      // The old scene leaves completely before the next one enters, so two layouts never blur into each other.
      if (!last) run(s.firstElementChild, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-60px) scale(.985)" }], t0 + len - 0.17, 0.16, "cubic-bezier(.6,0,.9,.4)");
    }
    for (const el of document.querySelectorAll("[data-drift]")) run(el, [{ transform: "none" }, { transform: "translate(" + -260 * el.dataset.drift + "px," + 200 * el.dataset.drift + "px) scale(1.2)" }], 0, total, "linear");
  };
  start();
})();
</script></body></html>`;
}
