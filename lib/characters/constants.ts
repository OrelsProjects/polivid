export const MAX_CHARACTER_NAME = 40;
export const MAX_SAVED_CHARACTERS = 20;
/** In characters: room for about 2,000 words. */
export const MAX_IMAGE_PROMPT = 14_000;
export const MAX_VOICE_DESCRIPTION = 400;
/** The voice design service rejects shorter descriptions. */
export const MIN_VOICE_DESCRIPTION = 20;
/** recorded: the read-aloud parts. uploaded: audio or video files with them talking. Both are cloned. premade: one of the ready-made voices. */
export const VOICE_MODES = ["none", "premade", "recorded", "designed", "uploaded"] as const;
export type VoiceMode = (typeof VOICE_MODES)[number];

export const isVoiceMode = (value: unknown): value is VoiceMode =>
  typeof value === "string" && (VOICE_MODES as readonly string[]).includes(value);
