import "server-only";
import { characterForAgent } from "./characters";
import { hasOpenRouterKey } from "@/lib/ai/openrouter";
import { getCharacter, getPickableCharacter } from "@/lib/characters/store";
import { IMAGE_MODEL_IDS, type ImageModelId } from "@/lib/images/models";
import { createCharacterFromInput } from "@/lib/characters/create-request";
import { generateCharacterImage } from "@/lib/characters/generate-image";
import { spendCharacterCredit } from "@/lib/characters/spend";
import { generateImage } from "@/lib/images/generate";
import { saveVoicePreview } from "@/lib/listen/audio";
import { listenUrl } from "@/lib/listen/link";
import { publicOrigin } from "@/lib/mcp/origin";
import { createSongDraft, songCharacterId } from "@/lib/music/song-draft";
import { designVoicePreviews } from "@/lib/production/adapters/elevenlabs";
import { isImageKey } from "@/lib/storage/upload-key";
import { isVideoTier, resolveModeTier } from "@/lib/video/modes";
import { DESIGN_PREVIEW_LINE } from "@/lib/voice/constants";
import type { ToolHandler } from "@/lib/tools/types";
import { asRecord, formatOf, text, toolError } from "./support";

const spendImage = async (userId: string, run: () => Promise<unknown>) => {
  const spend = await spendCharacterCredit(userId, "image");
  try {
    return await run();
  } catch (error) {
    await spend.refund().catch(() => undefined);
    return toolError(error, "Couldn't make that picture.");
  }
};

const pictureKey = (requested: unknown, attached: readonly string[]) => {
  const key = text(requested);
  if (key) return key;
  return attached.find((item) => isImageKey(item));
};

export const generateImageHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const referenceKeys = Array.isArray(row.referenceKeys)
    ? row.referenceKeys.filter((key): key is string => typeof key === "string")
    : [...ctx.attachedReferenceKeys];
  return spendImage(ctx.userId, () =>
    generateImage(ctx.userId, {
      prompt: text(row.prompt),
      format: formatOf(row.format),
      referenceKeys,
      model: imageModelOf(row.model),
    }),
  );
};

const imageModelOf = (value: unknown): ImageModelId | undefined =>
  typeof value === "string" && (IMAGE_MODEL_IDS as readonly string[]).includes(value) ? (value as ImageModelId) : undefined;

export const editImageHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const sourceKey = pictureKey(row.sourceKey, [
    ...ctx.attachedReferenceKeys,
    ...ctx.attachedMedia.filter((item) => item.kind === "image").map((item) => item.key),
  ]);
  if (!sourceKey) return { error: "Attach the picture to edit, or pass its upload key." };
  return spendImage(ctx.userId, () =>
    generateImage(ctx.userId, {
      prompt: text(row.prompt),
      format: formatOf(row.format),
      sourceKey,
    }),
  );
};

export const composeSongHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const tier = typeof row.tier === "string" && isVideoTier(row.tier) ? row.tier : "pro";
  const model = resolveModeTier("lyrics", tier)?.model;
  if (!model) return { error: "Pick a quality tier." };
  const requested = text(row.characterId);
  const characterId = songCharacterId(requested || ctx.attachedCharacterId);
  try {
    const character = characterId ? await getPickableCharacter(ctx.userId, characterId) : null;
    if (characterId && !character) return { error: "Pick a character from your library." };
    const hasSinger = ctx.attachedReferenceKeys.length > 0 || Boolean(character?.imageKey && model.referenceImages);
    const style = text(row.style).replace(/\s+/g, " ");
    const { draft, credits } = await createSongDraft(ctx.userId, {
      // A leading "Style:" line is how a song prompt carries its musical direction (readSongBrief).
      prompt: style ? `Style: ${style}\n${text(row.prompt)}` : text(row.prompt),
      length: typeof row.length === "number" ? row.length : 30,
      model: model.slug,
      characterId,
      hasSinger,
      demo: !hasOpenRouterKey(),
    });
    return {
      songId: draft.id,
      url: `/api/songs/${draft.id}`,
      listenUrl: listenUrl(ctx.origin ?? publicOrigin(), { kind: "song", id: draft.id }),
      seconds: draft.seconds,
      credits,
    };
  } catch (error) {
    return toolError(error, "Couldn't make the song.");
  }
};

export const createCharacterPortraitHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const characterId = text(row.characterId);
  const referenceKeys = Array.isArray(row.referenceKeys)
    ? row.referenceKeys.filter((key): key is string => typeof key === "string")
    : [];
  const character = characterId ? await getCharacter(ctx.userId, characterId).catch(() => null) : null;
  if (characterId && !character) return { error: "Pick a character from your library." };
  const spend = await spendCharacterCredit(ctx.userId, "character_image");
  try {
    return await generateCharacterImage(ctx.userId, text(row.description), {
      model: imageModelOf(row.model),
      referenceKeys,
      character,
    });
  } catch (error) {
    await spend.refund().catch(() => undefined);
    return toolError(error, "Couldn't generate that portrait.");
  }
};

export const designVoiceHandler: ToolHandler = async (input, ctx) => {
  const spend = await spendCharacterCredit(ctx.userId, "character_voice");
  try {
    const previews = await designVoicePreviews(text(asRecord(input).description), DESIGN_PREVIEW_LINE);
    const origin = ctx.origin ?? publicOrigin();
    return {
      previews: await Promise.all(
        previews.map(async ({ generatedVoiceId, audioBase64 }) => {
          // The voices are already paid for, so one that can't be saved still comes back, without a link.
          const id = await saveVoicePreview(audioBase64).catch((error) => {
            console.error("Could not save a voice preview", error);
            return null;
          });
          return { generatedVoiceId, ...(id ? { listenUrl: listenUrl(origin, { kind: "voice", id }) } : {}) };
        }),
      ),
    };
  } catch (error) {
    await spend.refund().catch(() => undefined);
    return toolError(error, "Couldn't design that voice.");
  }
};

export const createCharacterHandler: ToolHandler = async (input, ctx) => {
  try {
    const character = await createCharacterFromInput(ctx.userId, input);
    return characterForAgent(character);
  } catch (error) {
    return toolError(error, "Couldn't save that character.");
  }
};
