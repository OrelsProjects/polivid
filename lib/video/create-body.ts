import { smoothTransitionsApply } from "./transitions";
import { modeCanNarrate, modeTakesPremadeVoice } from "@/lib/voice/constants";
import { DEFAULT_BACKGROUND_ID } from "./backgrounds";
import type { CreateVideoSchema } from "./create-schema";
import { editValueFor, type EditOp } from "./edit-ops";
import { isVoicedGraphics, type GraphicsSource } from "./graphics/options";
import type { GenerationModelId } from "./models";
import {
  modeAcceptsReferenceImages,
  modeTakesDirectionPictures,
  modeAllowsMedia,
  modeNeedsUpload,
  videoModeById,
  type VideoModeId,
  type VideoTier,
} from "./modes";
import type { VideoFormat } from "./schema";
import type { AttachmentAssignment, PromptBrief } from "./shot-plan";
import type { VisualMedia } from "./stills";
import type { SwapEngine, SwapMethod } from "./swap";
import type { z } from "zod";

export type CreateVideoBody = z.input<typeof CreateVideoSchema>;

export interface CreateFormValues {
  prompt: string;
  format: VideoFormat;
  length: number;
  tier: VideoTier;
  model: GenerationModelId;
  mediaKey: string | null;
  referenceKeys: readonly string[];
  showText: boolean;
  presetId: string;
  visualDirection: string;
  characterId: string;
  /** A premade voice that speaks in place of the character's own. Empty for their own. */
  voiceId?: string;
  /** One of the character's looks. Empty for its default pictures. */
  characterLookId?: string;
  /** Also send one of the character's clips to models that take video. */
  useCharacterClip?: boolean;
  direction: string;
  scene: string;
  directionKeys: readonly string[];
  sceneKeys: readonly string[];
  media?: VisualMedia;
  verbatim?: boolean;
  /** Several clips run on from one another. Unset leaves it to the mode. */
  smoothTransitions?: boolean;
  /** A skit's approved plan, filmed exactly. */
  skitPlan?: { shot: string; seconds: number; sound: string; soundAt?: number; hold?: number }[];
  /** The page the script text was read from. */
  sourceUrl?: string;
  backgroundId?: string;
  backgroundKey?: string | null;
  /** The quick edit to make, and its setting. */
  op?: EditOp;
  opValue?: string;
  /** Character swap: replace someone in the video, or copy its moves. */
  swapMethod?: SwapMethod;
  /** Motion Graphics: read the script, follow the recording, or write from a brief. */
  graphicsFrom?: GraphicsSource | null;
  /** Character swap, replacing in the video: the Kling version that edits it. */
  swapModel?: SwapEngine;
  /** Character swap: re-voice the speech in the character's voice. Left out means yes. */
  characterVoice?: boolean;
  /** The parts of the upload to use, from the clip editor. Left out uses all of it. */
  mediaRanges?: { start: number; end: number }[] | null;
  /** Character swap, replacing in the video: every character swapped in, in order. Left out for one. */
  cast?: { characterId: string; characterLookId?: string }[];
}

export interface ApprovedPlan {
  cuts: readonly { seconds: number; camera: string; images?: readonly number[] }[];
  brief?: PromptBrief;
  attachmentRoles?: readonly AttachmentAssignment[];
}

/**
 * The request the create form sends. Fields a mode does not use are left out, so the
 * server never has to guess whether an empty value was meant.
 */
export const buildCreateBody = (input: {
  /** Unset on the plain create page, which films straight with the chosen model. */
  mode?: VideoModeId | null;
  /** Catalog slug the form was opened with. Left out when it is just the mode. */
  tool?: string | null;
  values: CreateFormValues;
  /** False when the tier films with a chat model, as motion graphics does. */
  usesVideoModel: boolean;
  songId?: string | null;
  plan?: ApprovedPlan | null;
}): CreateVideoBody => {
  const { values, plan } = input;
  const mode = input.mode ? videoModeById(input.mode) : null;
  const prompt = values.prompt.trim();
  // Direction pictures travel the same way as reference pictures: the server knows which they are.
  const acceptsReferences = !mode || modeAcceptsReferenceImages(mode) || modeTakesDirectionPictures(mode);
  const references =
    acceptsReferences && values.referenceKeys.length > 0 ? { referenceKeys: [...values.referenceKeys] } : {};

  if (!mode) {
    return {
      prompt,
      format: values.format,
      length: values.length,
      model: values.model,
      ...references,
      showText: values.showText,
      presetId: values.presetId,
      visualDirection: values.visualDirection,
      characterId: values.characterId,
      ...(values.voiceId ? { voiceId: values.voiceId } : {}),
    };
  }

  if (mode.id === "edit") {
    const op = values.op ?? "rotate";
    return {
      prompt: "",
      format: values.format,
      // The server reads the real length from the upload. This only satisfies the shared field.
      length: Math.max(2, Math.min(values.length, 180)),
      mode: mode.id,
      ...(input.tool && input.tool !== mode.id ? { tool: input.tool } : {}),
      tier: values.tier,
      ...(values.mediaKey ? { mediaKey: values.mediaKey } : {}),
      op,
      opValue: editValueFor(op, values.opValue),
    };
  }

  if (mode.engine === "swap") {
    return {
      prompt,
      format: values.format,
      // The server reads the real length from the upload. This only satisfies the shared field.
      length: Math.max(2, Math.min(values.length, 180)),
      mode: mode.id,
      ...(input.tool && input.tool !== mode.id ? { tool: input.tool } : {}),
      tier: values.tier,
      ...(values.mediaKey ? { mediaKey: values.mediaKey } : {}),
      characterId: values.characterId,
      ...(values.characterLookId ? { characterLookId: values.characterLookId } : {}),
      ...(values.swapMethod ? { swapMethod: values.swapMethod } : {}),
      ...(values.swapModel && values.swapMethod !== "moves" ? { swapModel: values.swapModel } : {}),
      ...(values.characterVoice === false ? { characterVoice: false } : {}),
      ...(values.mediaRanges && values.mediaRanges.length > 0 ? { mediaRanges: values.mediaRanges } : {}),
      ...(values.cast && values.cast.length > 1 ? { cast: values.cast } : {}),
    };
  }

  if (mode.id === "motion-graphics" && isVoicedGraphics(values.graphicsFrom)) {
    const recording = values.graphicsFrom === "recording";
    return {
      prompt,
      format: values.format,
      // The voice sets the real length on the server. This only satisfies the shared field.
      length: Math.max(2, Math.min(values.length, 120)),
      mode: mode.id,
      tier: "pro",
      graphicsFrom: values.graphicsFrom ?? undefined,
      ...(recording
        ? values.mediaKey
          ? { mediaKey: values.mediaKey }
          : {}
        : { characterId: values.characterId, ...(values.voiceId ? { voiceId: values.voiceId } : {}) }),
      presetId: values.presetId,
      visualDirection: values.visualDirection,
    };
  }

  const lyrics = mode.id === "lyrics";
  const media: VisualMedia = values.media && modeAllowsMedia(mode, values.media) ? values.media : "video";
  const needsUpload = modeNeedsUpload(mode);
  return {
    prompt,
    format: values.format,
    length: values.length,
    mode: mode.id,
    ...(input.tool && input.tool !== mode.id ? { tool: input.tool } : {}),
    tier: values.tier,
    ...(media !== "video" ? { media } : {}),
    ...(media === "loop"
      ? values.backgroundKey
        ? { backgroundKey: values.backgroundKey }
        : { backgroundId: values.backgroundId ?? DEFAULT_BACKGROUND_ID }
      : {}),
    ...(mode.spokenScript && values.verbatim ? { verbatim: true } : {}),
    ...(smoothTransitionsApply(mode.id) && typeof values.smoothTransitions === "boolean" ? { smoothTransitions: values.smoothTransitions } : {}),
    ...(mode.id === "skit" && values.skitPlan?.length
      ? {
          skitPlan: values.skitPlan.map((shot) => ({
            shot: shot.shot,
            seconds: shot.seconds,
            sound: shot.sound,
            ...(typeof shot.soundAt === "number" ? { soundAt: shot.soundAt } : {}),
            hold: shot.hold ?? 0,
          })),
        }
      : {}),
    ...(mode.spokenScript && values.sourceUrl ? { sourceUrl: values.sourceUrl } : {}),
    ...(input.usesVideoModel && media === "video" ? { model: values.model } : {}),
    ...(needsUpload && values.mediaKey ? { mediaKey: values.mediaKey, imageKey: values.mediaKey } : {}),
    ...references,
    showText: values.showText,
    presetId: values.presetId,
    visualDirection: values.visualDirection,
    ...(lyrics
      ? {
          direction: values.direction,
          scene: values.scene,
          ...(values.directionKeys.length > 0 ? { directionKeys: [...values.directionKeys] } : {}),
          ...(values.sceneKeys.length > 0 ? { sceneKeys: [...values.sceneKeys] } : {}),
        }
      : {}),
    ...(modeCanNarrate(mode.id) ? { characterId: values.characterId } : {}),
    ...(modeTakesPremadeVoice(mode.id) && values.voiceId ? { voiceId: values.voiceId } : {}),
    ...(modeCanNarrate(mode.id) && values.characterLookId ? { characterLookId: values.characterLookId } : {}),
    ...(modeCanNarrate(mode.id) && values.useCharacterClip ? { useCharacterClip: true } : {}),
    ...(input.songId ? { songId: input.songId } : {}),
    ...(plan
      ? {
          cuts: plan.cuts.map(({ seconds, camera, images }) => ({
            seconds,
            camera,
            ...(images && images.length > 0 ? { images: [...images] } : {}),
          })),
        }
      : {}),
    ...(mode.id === "prompt" && plan?.brief ? { brief: plan.brief } : {}),
    ...(mode.id === "prompt" && plan?.attachmentRoles ? { attachmentRoles: [...plan.attachmentRoles] } : {}),
  };
};
