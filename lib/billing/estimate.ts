import { isVoicedGraphicsJob, voicedGraphicsCredits } from "@/lib/video/graphics/options";
import { estimatedPictures, type LayoutStyle } from "@/lib/video/layout/styles";
import { lyricsCreditBreakdown } from "@/lib/music/song-plan";
import { EDIT_CREDITS } from "@/lib/video/edit-ops";
import { swapCredits, swapEngineForModel } from "@/lib/video/swap";
import { twinUsd } from "@/lib/twin/pricing";
import { filmedSecondsForCuts } from "@/lib/video/shot-plan";
import {
  clipDuration,
  clipResolution,
  generationModelById,
  generationModelBySlug,
  priceForResolution,
} from "@/lib/video/models";
import { lyricsClipDurations, singerModelsFor } from "@/lib/video/singer-models";
import { isDirectMode, isVideoTier, resolveModeTier } from "@/lib/video/modes";
import { filmedSeconds, isStitchedMode } from "@/lib/video/segments";
import { jobCreditsFromUsd, usdToCredits } from "./math";
import {
  LOOP_BASE_CREDITS,
  LOOP_CREDITS_PER_HALF_MINUTE,
  LOOP_MODEL,
  MAX_STILLS,
  SPEECH_USD_PER_SECOND,
  STILL_IMAGE_USD,
  STILLS_MODEL,
  STILLS_RENDER_CREDITS,
  stillCountFor,
  stillsUseDraft,
} from "@/lib/video/stills";
import { CAPTIONS_CREDITS, MOTION_GRAPHICS_CREDITS } from "./plans";

const SONG_USD_PER_SECOND = 0.02;
const VOICE_CHANGE_USD_PER_SECOND = 0.01;

export interface VideoCreditEstimateInput {
  demo?: boolean;
  mode?: string;
  /** `stills` prices drawn pictures and a voice; `loop` prices a voice over a background clip. */
  media?: string;
  tier?: string;
  modelId?: string;
  modelSlug?: string;
  resolution?: string;
  length: number;
  /** Pictures an animated-stills video draws, when its script sets the count. Unset counts them from the length. */
  pictures?: number;
  /** Reference pictures. A lyrics video with one uses lip-sync shots. */
  referenceCount?: number;
  /** The song was already made and paid for on the create page. */
  songReady?: boolean;
  /** On-screen cuts. Each one is filmed at least as long as the model allows. */
  cuts?: readonly { seconds: number; camera?: string }[];
  /** Clips the person chose. Unset means the fewest the model needs. */
  clips?: number;
  /** A skit in a drawn look draws its character once, before filming. */
  drawsCharacter?: boolean;
}

/** Credits for one song take: music by the second, plus a small charge when a character re-sings it. */
export const songCredits = (seconds: number, voiced: boolean) =>
  jobCreditsFromUsd(Math.max(0, seconds) * SONG_USD_PER_SECOND + (voiced ? Math.max(0, seconds) * VOICE_CHANGE_USD_PER_SECOND : 0));

/** Animated stills: each picture, the voice by the second, and one charge for the render. */
export const stillsCredits = (lengthSec: number, draft: boolean, pictureCount?: number) => {
  const seconds = Math.max(0, lengthSec);
  const count =
    pictureCount && Number.isInteger(pictureCount) && pictureCount > 0
      ? Math.min(MAX_STILLS, pictureCount)
      : stillCountFor(seconds);
  const pictures = count * (draft ? STILL_IMAGE_USD.draft : STILL_IMAGE_USD.final);
  return usdToCredits(pictures + seconds * SPEECH_USD_PER_SECOND) + STILLS_RENDER_CREDITS;
};

/** Narration over a background clip: a base charge, a little per half minute of render, and the voice. */
export const loopCredits = (lengthSec: number) => {
  const seconds = Math.max(0, lengthSec);
  return (
    LOOP_BASE_CREDITS +
    LOOP_CREDITS_PER_HALF_MINUTE * Math.max(1, Math.ceil(seconds / 30)) +
    usdToCredits(seconds * SPEECH_USD_PER_SECOND)
  );
};

export const videoJobCredits = (input: VideoCreditEstimateInput) => {
  if (input.demo || input.mode === "editor-export" || input.mode === "editor-review") return 0;
  if (isVoicedGraphicsJob({ mode: input.mode, model: input.modelSlug })) return voicedGraphicsCredits(input.length);
  if (input.mode === "motion-graphics") {
    const tier = input.tier ?? "pro";
    return MOTION_GRAPHICS_CREDITS[isVideoTier(tier) ? tier : "pro"];
  }
  if (input.mode === "captions") return CAPTIONS_CREDITS;
  if (input.mode === "edit") return EDIT_CREDITS;
  // Billed per second of the performance video, which the queue reads from the upload.
  if (input.mode === "swap") return swapCredits(input.length, input.resolution, swapEngineForModel(input.modelSlug ?? ""));
  // sync.so bills per second of the speech, by tier.
  if (input.mode === "twin") return jobCreditsFromUsd(twinUsd(input.length, input.tier));
  if (input.media === "stills" || input.modelSlug === STILLS_MODEL) {
    return stillsCredits(input.length, stillsUseDraft(input.tier), input.pictures);
  }
  if (input.media === "loop" || input.modelSlug === LOOP_MODEL) return loopCredits(input.length);
  const resolved = !input.modelId && !input.modelSlug && input.mode && input.tier
    ? resolveModeTier(input.mode, input.tier)
    : null;
  const model = input.modelId
    ? generationModelById(input.modelId)
    : generationModelBySlug(input.modelSlug ?? resolved?.model?.slug ?? "");
  if (!model) return jobCreditsFromUsd(0);
  const requestedResolution = input.resolution || resolved?.resolution;
  const resolution =
    requestedResolution && typeof priceForResolution(model, requestedResolution) === "number"
      ? requestedResolution
      : clipResolution(model.resolutions);
  const usd = priceForResolution(model, resolution);
  if (typeof usd !== "number") return jobCreditsFromUsd(0);
  if (input.mode === "lyrics") {
    const hasSinger = (input.referenceCount ?? 0) > 0;
    const singer = hasSinger ? (singerModelsFor(model.slug)[0] ?? null) : null;
    const credits = lyricsCreditBreakdown(
      input.length,
      lyricsClipDurations(model, hasSinger),
      Boolean(singer),
      input.cuts,
    );
    const singerResolution = singer
      ? singer.resolutions.includes(resolution)
        ? resolution
        : clipResolution(singer.resolutions)
      : resolution;
    const singerUsd = singer ? priceForResolution(singer, singerResolution) : 0;
    const picture =
      credits.brollSeconds * usd + (typeof singerUsd === "number" ? credits.singerSeconds * singerUsd : 0);
    return jobCreditsFromUsd(picture + (input.songReady ? 0 : credits.songSeconds * SONG_USD_PER_SECOND));
  }
  // Planned shots, and a skit's beats: each one is filmed at least as long as the model allows.
  if ((input.mode === "prompt" || input.mode === "skit") && input.cuts && input.cuts.length > 0) {
    const character = input.mode === "skit" && input.drawsCharacter ? STILL_IMAGE_USD.final : 0;
    // A skit whose model speaks the lines inside the clip has that speech split out and changed into the character's voice.
    const revoice = input.mode === "skit" && model.audio ? 2 * VOICE_CHANGE_USD_PER_SECOND * Math.max(0, input.length) : 0;
    return jobCreditsFromUsd(usd * filmedSecondsForCuts(input.length, model.durations, input.cuts) + character + revoice);
  }
  const seconds = isStitchedMode(input.mode)
    ? filmedSeconds(input.length, model.durations, input.clips)
    : isDirectMode(input.mode)
      ? // One clip, at a length the model can film.
        clipDuration(Math.max(0, input.length), model.durations)
      : Math.max(0, input.length);
  // A UGC ad paints one final-quality still of the character with the product before filming it.
  const still = input.mode === "ugc" ? STILL_IMAGE_USD.final : 0;
  return jobCreditsFromUsd(usd * seconds + still);
};

export const productionCredits = (usd: number, demo = false) => (demo ? 0 : jobCreditsFromUsd(usd));

export const spentCredits = (usd: number) => usdToCredits(usd, 0);

/** Timing the words, planning the layouts, finding the face, and the render. */
const LAYOUT_BASE_CREDITS = 5;

/**
 * A layout style applied to a finished video: nothing is filmed again, so it costs the pictures
 * it draws at final quality, plus a small base. Uploads the person gives take the place of
 * drawn pictures, so each one makes it cheaper.
 */
export const layoutStyleCredits = (input: { style: LayoutStyle; seconds: number; uploads?: number; demo?: boolean }) => {
  if (input.demo) return 0;
  const pictures = Math.max(0, estimatedPictures(input.style, input.seconds) - (input.uploads ?? 0));
  return LAYOUT_BASE_CREDITS + usdToCredits(pictures * STILL_IMAGE_USD.final);
};
