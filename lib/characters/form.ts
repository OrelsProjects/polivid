import "server-only";
import { isImageKey, isOwnedUploadKey } from "@/lib/storage/upload-key";
import { MAX_SAMPLE_BYTES, SAMPLE_PROMPTS, audioSampleType } from "@/lib/voice/constants";
import { MAX_CHARACTER_IMAGES } from "./media";

const asString = (value: FormDataEntryValue | null) => (typeof value === "string" ? value : "");

export const readCharacterForm = (form: FormData) => {
  const samples = form.getAll("samples").filter((entry): entry is File => entry instanceof File);
  return {
    name: asString(form.get("name")),
    imageKey: asString(form.get("imageKey")),
    imagePrompt: asString(form.get("imagePrompt")),
    voiceMode: asString(form.get("voiceMode")) || "none",
    generatedVoiceId: asString(form.get("generatedVoiceId")),
    premadeVoiceId: asString(form.get("premadeVoiceId")),
    voiceDescription: asString(form.get("voiceDescription")),
    keepVoice: asString(form.get("keepVoice")) === "yes",
    consent: asString(form.get("consent")),
    // Profile fields are only written when the form sends them.
    ...(form.has("description") ? { description: asString(form.get("description")) } : {}),
    ...(form.has("personality") ? { personality: asString(form.get("personality")) } : {}),
    ...(form.has("speakingStyle") ? { speakingStyle: asString(form.get("speakingStyle")) } : {}),
    ...(form.get("pictureConsent") === "yes" ? { pictureConsent: "yes" } : {}),
    /** More pictures of them, beyond the main one, for the character's picture library. */
    extraImageKeys: form
      .getAll("extraImageKeys")
      .filter((entry): entry is string => typeof entry === "string")
      .map((key) => key.trim())
      .filter(Boolean),
    samples,
  };
};

/** Throws unless every extra picture is the person's own upload and they fit in the library with the main one. */
export const checkExtraImageKeys = (userId: string, keys: string[]) => {
  if (keys.length > MAX_CHARACTER_IMAGES - 1) throw new Error(`A character holds up to ${MAX_CHARACTER_IMAGES} pictures.`);
  for (const key of keys) {
    if (!isOwnedUploadKey(userId, key) || !isImageKey(key)) throw new Error("Use pictures from your own uploads.");
  }
};

/** Voice files the person uploaded, read as they are. The store checks how many and how big. */
const uploadedFiles = async (samples: File[]) =>
  Promise.all(
    samples.map(async (sample) => ({ bytes: new Uint8Array(await sample.arrayBuffer()), type: sample.type, name: sample.name })),
  );

/** A cloned voice needs the uploader's confirmation that they may clone it. */
export const voiceNeedsConsent = (parsed: ReturnType<typeof readCharacterForm>) =>
  (parsed.voiceMode === "recorded" || parsed.voiceMode === "uploaded") && !parsed.keepVoice && parsed.consent !== "yes";

/** The sound files the form's voice is built from: the recorded parts, uploaded files, or none. */
export const voiceFiles = async (parsed: ReturnType<typeof readCharacterForm>) => {
  if (parsed.keepVoice) return [];
  if (parsed.voiceMode === "recorded") return sampleFiles(parsed.samples);
  if (parsed.voiceMode === "uploaded") return uploadedFiles(parsed.samples);
  return [];
};

export const sampleFiles = async (samples: File[]) => {
  if (samples.length !== SAMPLE_PROMPTS.length) {
    throw new Error(`Record all ${SAMPLE_PROMPTS.length} parts.`);
  }
  const files = [];
  for (const sample of samples) {
    if (sample.size > MAX_SAMPLE_BYTES) throw new Error("Keep each take under thirty seconds.");
    if (!audioSampleType(sample.type, sample.name)) throw new Error("Each part needs to be an audio recording.");
    files.push({
      bytes: new Uint8Array(await sample.arrayBuffer()),
      type: sample.type,
      name: sample.name,
    });
  }
  return files;
};
