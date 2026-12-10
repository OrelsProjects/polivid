import type { SeedanceReason } from "@/lib/images/provenance";
import { SEEDANCE_STILL_MODEL } from "@/lib/images/models";
import { generationModelById, generationModelBySlug } from "./models";
import type { VideoFormat } from "./schema";

const FACE_MESSAGE_START = "Seedance only accepts faces made with Seedream";

export const SEEDANCE_FACE_MESSAGE = `${FACE_MESSAGE_START} from words alone, with no reference pictures. To film this picture, pick another model (e.g. Wan 3.0).`;

/** Whether a saved error is the face refusal, in today's wording or an older one. */
export const isSeedanceFaceMessage = (message: string | null | undefined) =>
  message?.startsWith(FACE_MESSAGE_START) === true;

/** Seedance 2.5 and 2.0 refuse a face unless Seedream made it from words alone and it is sent unmodified. */
export const isSeedanceModel = (modelIdOrSlug: string | undefined | null) => {
  if (!modelIdOrSlug) return false;
  const model = generationModelBySlug(modelIdOrSlug) ?? generationModelById(modelIdOrSlug);
  return model?.vendor === "Seedance";
};

const REASON_DETAIL: Record<SeedanceReason, string> = {
  references: "It was drawn from reference pictures.",
  not_seedream: "It was not made with Seedream.",
  expired: "It was made with Seedream more than 30 days ago.",
  modified: "It was changed after Seedream made it.",
};

/** The call that makes a new still, and the picture it stands in for. */
export interface SeedanceFix {
  tool: "generate_image";
  args: { model: typeof SEEDANCE_STILL_MODEL; prompt: string; format?: VideoFormat };
  replaces: string;
}

/** A prompt that leans on a picture means nothing once the picture is left out. */
const LEANS_ON_A_PICTURE = /\breferenc(?:e|es|ed)\b|\bpictures?\s+\d|\bthis (?:exact )?picture\b/i;

/**
 * The one call that gets past a refusal: the same words drawn again by Seedream, with no reference
 * pictures. Null when the picture came from other pictures, or nobody knows its words, because
 * then no new Seedream still would keep the face.
 */
export const seedreamFix = (
  key: string,
  reason: SeedanceReason,
  prompt: string | null,
  format?: VideoFormat,
): SeedanceFix | null => {
  const words = prompt?.trim() ?? "";
  if (reason === "references" || words.length < 3 || LEANS_ON_A_PICTURE.test(words)) return null;
  return {
    tool: "generate_image",
    args: { model: SEEDANCE_STILL_MODEL, prompt: words, ...(format ? { format } : {}) },
    replaces: key,
  };
};

export class SeedanceFaceError extends Error {
  readonly fix: SeedanceFix | null;
  constructor(
    readonly key: string,
    readonly reason: SeedanceReason,
    prompt: string | null,
    format?: VideoFormat,
    characterId?: string,
  ) {
    super(`${SEEDANCE_FACE_MESSAGE} ${REASON_DETAIL[reason]}`);
    this.name = "SeedanceFaceError";
    // A character keeps its own pictures. A new face would be someone else.
    this.fix = characterId ? null : seedreamFix(key, reason, prompt, format);
  }
}

/** Seedance's own refusal of a face, as the provider words it. */
export const isSeedanceFaceRefusal = (message: string) =>
  /may contain real person|generate it with bytedance-seed\/seedream/i.test(message);
