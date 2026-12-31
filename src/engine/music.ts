/** Original background music, computed here note by note. No samples and no third-party recordings, so nothing to license. */
export const MUSIC_RATE = 44_100;
const TAU = Math.PI * 2;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[45, 57, 60, 64, 71], [41, 57, 60, 65, 67], [48, 55, 60, 64, 71], [43, 55, 59, 62, 69]];

/** `cuts`: when a new scene starts; a soft sweep leads into each one. */
export function compose(seconds: number, cuts: number[], bpm = 100) {
  const n = Math.ceil(seconds * MUSIC_RATE);
  const [L, R] = [new Float32Array(n), new Float32Array(n)];
  let seed = 20261231;
  const noise = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 31 - 1; };
  const add = (at: number, length: number, f: (t: number) => number, pan = 0) => {
    const a = Math.round(at * MUSIC_RATE);
    const m = Math.min(n - a, Math.round(length * MUSIC_RATE));
    for (let i = Math.max(0, -a); i < m; i++) { const v = f(i / MUSIC_RATE); L[a + i] += v * (1 - Math.max(0, pan)); R[a + i] += v * (1 + Math.min(0, pan)); }
  };
  const beat = 60 / bpm;
  for (let i = 0; i * beat < seconds; i++) {
    const t = i * beat;
    const chord = CHORDS[Math.floor(i / 8) % 4];
    if (i % 8 === 0) for (const [k, note] of chord.slice(1).entries()) {
      const d = beat * 8 + 0.6;
      add(t, d, (x) => 0.022 * (Math.sin(TAU * hz(note) * x) + Math.sin(TAU * hz(note) * 1.003 * x + 1)) * Math.min(1, x * 1.6) * Math.min(1, (d - x) * 1.6), k % 2 ? 0.35 : -0.35);
    }
    if (i >= 4) add(t, 0.32, (x) => 0.3 * Math.sin(TAU * (45 * x + 2.2 * (1 - Math.exp(-x * 30)))) * Math.exp(-x * 11));
    if (i >= 8 && i % 2) { let low = 0; add(t, 0.16, (x) => { const v = noise(); const h = v - low; low = v; return 0.035 * h * Math.exp(-x * 26); }); }
    for (const off of [0, 0.5]) add(t + off * beat, 0.3, (x) => 0.11 * Math.sin(TAU * hz(chord[0] - 12) * x) * Math.exp(-x * 7) * Math.min(1, x * 180));
    for (let k = 0; k < 4; k++) {
      const f = hz(chord[1 + ((i * 3 + k * 2) % 4)] + 12);
      add(t + (k * beat) / 4, 0.5, (x) => 0.026 * (Math.sin(TAU * f * x) + 0.35 * Math.sin(TAU * 2 * f * x)) * Math.exp(-x * 9) * Math.min(1, x * 400), k % 2 ? 0.55 : -0.55);
    }
  }
  for (const c of cuts) { let a = 0, b = 0; add(c - 0.35, 0.5, (x) => { const k = x / 0.5; a += (noise() - a) * (0.04 + 0.3 * k); b += (a - b) * 0.4; return 0.32 * (a - b) * Math.sin(Math.PI * k); }); }
  return [L, R];
}
