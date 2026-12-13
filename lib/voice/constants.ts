export const STUDIO_VOICE_ID = "studio";
export const OFF_VOICE_ID = "off";
export const MAX_VOICE_NAME = 40;
export const MAX_SAVED_VOICES = 20;
export const MIN_SAMPLE_BYTES = 1_500;
export const MAX_SAMPLE_BYTES = 8_000_000;
export const MAX_SAMPLE_SECONDS = 30;
export const MAX_VOICE_UPLOAD_SECONDS = 150;
/** A voice can be built from this many recordings at once. */
export const MAX_VOICE_FILES = 5;
/** Seconds of sound the browser sends across all recordings. */
export const MAX_VOICE_TOTAL_SECONDS = 120;
/**
 * Bytes the browser sends across all recordings in one request: under the 4.5 MB a Vercel function
 * accepts, with room for the rest of the form. Recordings are trimmed to fit.
 */
export const MAX_VOICE_REQUEST_BYTES = 4_000_000;
export const VOICE_CONSENT_LABEL =
  "This is my voice, or I have the speaker's permission or other valid authorization to clone and use it.";
export const VOICE_CONSENT_ERROR = "Confirm you have permission to clone and use this voice.";

/** Songs re-sing the vocal in this voice, so the clone needs real singing, not only speech. */
export const SAMPLE_PROMPTS = [
  {
    id: "news",
    kind: "speak",
    label: "Straight",
    text: "This morning I finally tried the little coffee place on the corner. The line was out the door, the music was loud, and the croissants were gone by nine.",
    minSeconds: 8,
  },
  {
    id: "turn",
    kind: "speak",
    label: "A turn",
    text: "Wait, look at this. See how the light hits the water right here? That's the shot. Everything before it was practice. Everything after it is the good part.",
    minSeconds: 8,
  },
  {
    id: "close",
    kind: "speak",
    label: "The point",
    text: "If you remember one thing, remember this: start small, and keep going. Nobody gets it right on the first try. Make something today, and make it better tomorrow.",
    minSeconds: 8,
  },
  {
    id: "easy",
    kind: "speak",
    label: "Relaxed",
    text: "Honestly, it's simpler than it sounds. You write it once, you hit share, and you get on with your day. That's it. No tricks, no fine print, nothing to set up.",
    minSeconds: 8,
  },
  {
    id: "sing",
    kind: "sing",
    label: "Sing",
    text: "Sing any song you know well, like a chorus you love or Happy Birthday. Sing it out at your normal volume, no music playing.",
    minSeconds: 12,
  },
  {
    id: "sing-high",
    kind: "sing",
    label: "Sing it big",
    text: "Sing again with more energy, a little higher, like the big final chorus. Hold a few long notes.",
    minSeconds: 12,
  },
] as const;

const AUDIO_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
  "audio/aac",
  "video/webm",
]);

const VOICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Prompt, voiceover, image, lyrics, and shorts can carry a voice track. */
export const modeCanNarrate = (mode?: string | null) =>
  !mode ||
  mode === "prompt" ||
  mode === "voiceover" ||
  mode === "image" ||
  mode === "lyrics" ||
  mode === "shorts" ||
  mode === "avatar" ||
  mode === "ugc" ||
  mode === "skit" ||
  mode === "twin";

/** Modes where one of the premade voices can speak in place of the character's own. A lyrics video sings instead. */
export const modeTakesPremadeVoice = (mode?: string | null) => modeCanNarrate(mode) && mode !== "lyrics";

/** A saved character with a face and a voice. Off and the studio narrator have no picture. */
export const isPresenterCharacter = (id?: string | null) =>
  Boolean(id) && id !== OFF_VOICE_ID && id !== STUDIO_VOICE_ID;

export const defaultVoiceForMode = (mode?: string | null) =>
  mode === "voiceover" ? STUDIO_VOICE_ID : OFF_VOICE_ID;

export const isCharacterId = (value: unknown): value is string =>
  value === OFF_VOICE_ID || value === STUDIO_VOICE_ID || (typeof value === "string" && VOICE_ID.test(value));

export const isVoiceSettingId = isCharacterId;
export const defaultCharacterForMode = defaultVoiceForMode;

export const cleanVoiceName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, MAX_VOICE_NAME);

export const audioSampleType = (type: string, name: string) => {
  const normalized = type.split(";")[0]?.trim().toLowerCase() ?? "";
  if (AUDIO_TYPES.has(normalized)) return normalized;
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "webm") return "audio/webm";
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "wav") return "audio/wav";
  if (ext === "m4a" || ext === "mp4" || ext === "aac") return "audio/mp4";
  if (ext === "ogg") return "audio/ogg";
  return "";
};

export const validateSamples = (files: { size: number; type: string; name: string }[]) => {
  if (files.length !== SAMPLE_PROMPTS.length) {
    return `Record all ${SAMPLE_PROMPTS.length} parts.`;
  }
  for (const [index, file] of files.entries()) {
    if (!audioSampleType(file.type, file.name)) return `Part ${index + 1} needs to be an audio recording.`;
    if (file.size < MIN_SAMPLE_BYTES) return `Part ${index + 1} is too short. Record the whole part.`;
    if (file.size > MAX_SAMPLE_BYTES) return `Part ${index + 1} is too long. Keep each take under thirty seconds.`;
  }
  return null;
};

export const extensionForSample = (type: string) => {
  if (type.includes("mp4") || type.includes("aac")) return "m4a";
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  if (type.includes("wav")) return "wav";
  if (type.includes("ogg")) return "ogg";
  return "webm";
};

/** Voice design reads a sample in each new voice, and the service rejects samples under 100 characters. */
export const DESIGN_PREVIEW_LINE =
  "This is your voice on a video. It will read every script the same way, with the same pace, warmth, and energy you hear right now.";
