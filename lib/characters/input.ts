import { MAX_SAMPLE_BYTES, MAX_VOICE_FILES, MIN_SAMPLE_BYTES, SAMPLE_PROMPTS, audioSampleType, cleanVoiceName, validateSamples } from "@/lib/voice/constants";
import { premadeVoiceById } from "@/lib/voice/premade";
import { MAX_CHARACTER_NAME, MAX_IMAGE_PROMPT, MAX_VOICE_DESCRIPTION, MIN_VOICE_DESCRIPTION, isVoiceMode, type VoiceMode } from "./constants";

export interface CharacterFields {
  name: string;
  imageKey: string;
  imagePrompt: string;
  voiceMode: VoiceMode;
  generatedVoiceId: string;
  /** The ready-made voice picked. Empty unless voiceMode is premade. */
  premadeVoiceId: string;
  voiceDescription: string;
}

export const parseCharacterFields = (input: {
  name?: unknown;
  imageKey?: unknown;
  imagePrompt?: unknown;
  voiceMode?: unknown;
  generatedVoiceId?: unknown;
  premadeVoiceId?: unknown;
  voiceDescription?: unknown;
  requireImage?: boolean;
}): CharacterFields => {
  const name = cleanVoiceName(typeof input.name === "string" ? input.name : "");
  if (name.length < 2 || name.length > MAX_CHARACTER_NAME) throw new Error("Give the character a name.");
  const imageKey = typeof input.imageKey === "string" ? input.imageKey.trim() : "";
  if (input.requireImage !== false && !imageKey) throw new Error("Add a picture of this character.");
  const imagePrompt = typeof input.imagePrompt === "string" ? input.imagePrompt.trim().slice(0, MAX_IMAGE_PROMPT) : "";
  const voiceMode = isVoiceMode(input.voiceMode) ? input.voiceMode : "none";
  const generatedVoiceId = typeof input.generatedVoiceId === "string" ? input.generatedVoiceId.trim() : "";
  const voiceDescription =
    typeof input.voiceDescription === "string" ? input.voiceDescription.trim().slice(0, MAX_VOICE_DESCRIPTION) : "";
  if (voiceMode === "designed") {
    if (!generatedVoiceId) throw new Error("Pick one of the designed voices.");
    if (voiceDescription.length < MIN_VOICE_DESCRIPTION) throw new Error("Describe the voice in at least 20 characters.");
  }
  const premadeVoiceId = voiceMode === "premade" ? (premadeVoiceById(input.premadeVoiceId)?.id ?? "") : "";
  if (voiceMode === "premade" && !premadeVoiceId) throw new Error("Pick one of the premade voices.");
  return { name, imageKey, imagePrompt, voiceMode, generatedVoiceId, premadeVoiceId, voiceDescription };
};

/** Voice files the person uploaded: one to MAX_VOICE_FILES, each with enough sound and not too much. */
export const uploadedSamplesProblem = (files: { size: number; type: string; name: string }[]) => {
  if (files.length === 0) return "Add a video or recording of them talking.";
  if (files.length > MAX_VOICE_FILES) return `Use at most ${MAX_VOICE_FILES} files.`;
  for (const [index, file] of files.entries()) {
    if (!audioSampleType(file.type, file.name)) return `File ${index + 1} isn't audio the voice service can read.`;
    if (file.size < MIN_SAMPLE_BYTES) return `File ${index + 1} has too little speech. Use one where they talk.`;
    if (file.size > MAX_SAMPLE_BYTES) return `File ${index + 1} is too long.`;
  }
  return null;
};

export const recordedSamplesProblem = (files: { size: number; type: string; name: string }[]) => {
  if (files.length === 0) return `Record all ${SAMPLE_PROMPTS.length} parts.`;
  return validateSamples(files);
};
