/** The fixed brand voices. Chosen by the owner; nothing in the app may change or randomise them. */
export const BRAND_VOICES = {
  navonixx: { name: "Navonixx", voice: "en-US-Chirp3-HD-Alnilam" },
  "ethan-alderwell": { name: "Ethan Alderwell", voice: "en-US-Chirp3-HD-Orus" },
  navocode: { name: "NavoCode", voice: "en-US-Chirp3-HD-Enceladus" },
  roninverse: { name: "RoninVerse", voice: "en-US-Chirp3-HD-Charon" },
  "ai-hunt-daily": { name: "AI Hunt Daily", voice: "en-US-Chirp3-HD-Charon" },
  "olivia-bennett": { name: "Olivia Bennett", voice: "en-US-Chirp3-HD-Aoede" },
} as const;
export type BrandVoice = keyof typeof BRAND_VOICES;
export const BRAND_VOICE_IDS = Object.keys(BRAND_VOICES) as [BrandVoice, ...BrandVoice[]];
