/**
 * Ready-made voices anyone can use, for a saved character or for one video.
 *
 * They are ElevenLabs "Infinity" library voices, which have no end date and take none of the account's
 * voice slots. Its older stock voices (Roger, Sarah, and the rest) stop working on December 31, 2026,
 * so none of those belong here. Samples are in public/voice-samples.
 */
export interface PremadeVoice {
  id: string;
  name: string;
  /** How it sounds, in a few words. */
  detail: string;
  gender: "female" | "male";
  accent: "American" | "British" | "Australian";
  /** ElevenLabs voice id. */
  providerVoiceId: string;
}

export const PREMADE_VOICES = [
  { id: "talia", name: "Talia", detail: "Warm and soft", gender: "female", accent: "American", providerVoiceId: "OZ0L6eISlOejga3XjDFt" },
  { id: "jade", name: "Jade", detail: "Fast, playful, high energy", gender: "female", accent: "American", providerVoiceId: "g7LVvkPWALzPxOQbF6OE" },
  { id: "maisie", name: "Maisie", detail: "Friendly and casual", gender: "female", accent: "American", providerVoiceId: "QtY3JBOUKEB5xzrRfOKc" },
  { id: "elara", name: "Elara", detail: "Bright, clear narrator", gender: "female", accent: "American", providerVoiceId: "WQP7cQUF5aAS6Axh5yaa" },
  { id: "alicia", name: "Alicia", detail: "Polished news anchor", gender: "female", accent: "British", providerVoiceId: "BFd5oBc2DDna33pSi4Gf" },
  { id: "caleb", name: "Caleb", detail: "Down-to-earth, easy to like", gender: "male", accent: "American", providerVoiceId: "AaOhDHYJ1XLZk74lXhdE" },
  { id: "lawrence", name: "Lawrence", detail: "Crisp and energetic", gender: "male", accent: "American", providerVoiceId: "ktkP7Nsj67dw2zcplQYt" },
  { id: "sawyer", name: "Sawyer", detail: "Deep, gravelly storyteller", gender: "male", accent: "American", providerVoiceId: "8dEUmyPMdDdK91vboYih" },
  { id: "eldrin", name: "Eldrin", detail: "Gritty, trustworthy baritone", gender: "male", accent: "British", providerVoiceId: "6WwXjDDEMyNmFG95zycZ" },
  { id: "baxter", name: "Baxter", detail: "Dry and calm", gender: "male", accent: "Australian", providerVoiceId: "jSuBIjxMKhqIfb0wCK1F" },
] as const satisfies readonly PremadeVoice[];

export type PremadeVoiceId = (typeof PREMADE_VOICES)[number]["id"];

export const PREMADE_VOICE_IDS = PREMADE_VOICES.map((voice) => voice.id) as [PremadeVoiceId, ...PremadeVoiceId[]];

export const premadeVoiceById = (id: unknown): PremadeVoice | null => PREMADE_VOICES.find((voice) => voice.id === id) ?? null;

/** The premade voice an ElevenLabs id belongs to. Null for a cloned or designed voice. */
export const premadeVoiceByProvider = (providerVoiceId: string | null | undefined): PremadeVoice | null =>
  PREMADE_VOICES.find((voice) => voice.providerVoiceId === providerVoiceId) ?? null;

export const premadeVoiceSample = (id: string) => `/voice-samples/${id}.mp3`;

/** A character's premade voice in a label, such as "Talia voice". */
export const premadeVoiceLabel = (id: string | null | undefined) => {
  const voice = premadeVoiceById(id);
  return voice ? `${voice.name} voice` : "Premade voice";
};
