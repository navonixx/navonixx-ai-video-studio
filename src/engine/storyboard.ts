import { z } from "zod";
import { BRAND_VOICE_IDS } from "./voices.ts";

/**
 * What an AI model (or a person) writes. It is data only: no HTML, CSS or script ever comes from outside,
 * so a hostile website can at most put odd words into a video, never code into the renderer.
 */
export const FORMATS = { landscape: [1920, 1080], vertical: [1080, 1920], square: [1080, 1080] } as const;
export type Format = keyof typeof FORMATS;
export const DURATIONS = [15, 20, 30, 60] as const;
export const FPS = 30;

const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a colour like #0055ea");
const line = (max: number) => z.string().trim().min(1).max(max);
const base = { narration: z.string().trim().max(400).default("") };

export const Scene = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("hook"), ...base, kicker: line(40).optional(), headline: line(70) }),
  z.strictObject({ kind: z.literal("laptop"), ...base, headline: line(60), scrollTo: z.number().min(0).max(1).default(0.5) }),
  z.strictObject({ kind: z.literal("cards"), ...base, headline: line(60), items: z.array(line(32)).min(2).max(6) }),
  z.strictObject({ kind: z.literal("phone"), ...base, headline: line(60), body: line(110).optional() }),
  z.strictObject({ kind: z.literal("outro"), ...base, headline: line(60), button: line(28), address: line(60) }),
]);
export type Scene = z.infer<typeof Scene>;

export const Storyboard = z.strictObject({
  title: line(80),
  format: z.enum(Object.keys(FORMATS) as [Format, ...Format[]]),
  duration: z.literal(DURATIONS),
  voice: z.enum(BRAND_VOICE_IDS).nullable(),
  music: z.enum(["none", "soft", "medium"]).default("soft"),
  subtitles: z.boolean().default(true),
  colors: z.strictObject({ background: color, text: color, accent: color }),
  scenes: z.array(Scene).min(2).max(12),
});
export type Storyboard = z.infer<typeof Storyboard>;
