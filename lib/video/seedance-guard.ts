import type { SeedanceReason } from "@/lib/images/provenance";
import { SEEDANCE_STILL_MODEL } from "@/lib/images/models";
import { generationModelById, generationModelBySlug } from "./models";
import type { VideoFormat } from "./schema";

export const SEEDANCE_FACE_MESSAGE =
  "Seedance only accepts faces made with Seedream. Regenerate this still with Seedream 5.5, or pick another model (e.g. Kling 4.0).";

/** Seedance 2.5 and 2.0 refuse a face unless it is a Seedream picture sent unmodified. */
export const isSeedanceModel = (modelIdOrSlug: string | undefined | null) => {
  if (!modelIdOrSlug) return false;
  const model = generationModelBySlug(modelIdOrSlug) ?? generationModelById(modelIdOrSlug);
  return model?.vendor === "Seedance";
};

const REASON_DETAIL: Record<SeedanceReason, string> = {
  not_seedream: "It was not made with Seedream.",
  expired: "It was made with Seedream more than 30 days ago.",
  modified: "It was changed after Seedream made it.",
};

export const SAME_PICTURE_PROMPT = "The same picture: the same person, pose, clothes, place and framing. Change nothing.";
export const SAME_PERSON_DESCRIPTION = "Keep them exactly as they are in their pictures.";

export type SeedanceFix =
  | {
      tool: "generate_image";
      args: { model: typeof SEEDANCE_STILL_MODEL; prompt: string; referenceKeys: string[]; format?: VideoFormat };
    }
  | {
      tool: "create_character_portrait";
      args: { model: typeof SEEDANCE_STILL_MODEL; characterId: string; description: string };
    };

/**
 * The one call that fixes a refused picture. A character's picture gets a Seedream portrait that
 * becomes its main picture; any other picture is made again with Seedream, from its prompt when known.
 */
export const seedreamFix = (key: string, prompt: string | null, format?: VideoFormat, characterId?: string): SeedanceFix =>
  characterId
    ? { tool: "create_character_portrait", args: { model: SEEDANCE_STILL_MODEL, characterId, description: SAME_PERSON_DESCRIPTION } }
    : {
        tool: "generate_image",
        args: {
          model: SEEDANCE_STILL_MODEL,
          prompt: prompt?.trim() || SAME_PICTURE_PROMPT,
          referenceKeys: [key],
          ...(format ? { format } : {}),
        },
      };

export class SeedanceFaceError extends Error {
  readonly fix: SeedanceFix;
  constructor(
    readonly key: string,
    readonly reason: SeedanceReason,
    prompt: string | null,
    format?: VideoFormat,
    characterId?: string,
  ) {
    super(`${SEEDANCE_FACE_MESSAGE} ${REASON_DETAIL[reason]}`);
    this.name = "SeedanceFaceError";
    this.fix = seedreamFix(key, prompt, format, characterId);
  }
}

/** Seedance's own refusal of a face, as the provider words it. */
export const isSeedanceFaceRefusal = (message: string) =>
  /may contain real person|generate it with bytedance-seed\/seedream/i.test(message);
