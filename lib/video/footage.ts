import "server-only";
import { isRendererError, RENDER_FAILED_MESSAGE } from "@/lib/editor/render-failure";
import { isSeedanceFaceRefusal, SEEDANCE_FACE_MESSAGE } from "./seedance-guard";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fitNarration, mixNarration } from "@/lib/voice/speak";
import { finishGeminiVideo, submitGeminiVideo } from "./gemini-footage";
import { finishKlingVideo, submitKlingVideo } from "./kling-footage";
import { assertVideoId, hasVideoMedia, isVideoId, putVideoMedia, readVideoMedia, videoMediaResponse } from "./media-store";
import { clipDuration, clipResolution, GENERATION_MODELS, generationModelBySlug, type VideoProvider } from "./models";
import { talkingHeadBody } from "./talking-head-request";
import { prepareFootageForSeeking } from "./prepare-footage";
import {
  checkVideoBytes,
  errorMessage,
  FootageStopped,
  isRetryableStatus,
  logMiss,
  messageFrom,
  ModelDeclined,
  sleep,
  stopIfCanceled,
} from "./provider-http";
import { readClipReport, type ClipReport } from "./clip-progress";
import type { VideoFormat } from "./schema";

export { FootageStopped } from "./provider-http";

const API = "https://openrouter.ai/api/v1";

/** OpenRouter asks for 10 to 30 seconds between polls. A cancel is still noticed within 2.5. */
const OPENROUTER_POLL_CHECKS = 4;
const OPENROUTER_CHECK_MS = 2500;

export const footageKey = (id: string) => `${assertVideoId(id)}.mp4`;

/** The filmed clip before a voice is laid on top. */
export const sourceFootageKey = (id: string) => `${assertVideoId(id)}.source.mp4`;

/** The character voice fitted to the picture, stored beside the footage. */
export const voiceMediaKey = (id: string) => `${assertVideoId(id)}.voice.mp3`;

export const hasFootage = async (id: string) => isVideoId(id) && hasVideoMedia(footageKey(id));

export const hasSourceFootage = async (id: string) => isVideoId(id) && hasVideoMedia(sourceFootageKey(id));

export const hasVoiceLayer = async (id: string) => isVideoId(id) && hasVideoMedia(voiceMediaKey(id));

/** Streams the clip and honors Range. Null when the video has no clip. */
export const footageResponse = (id: string, rangeHeader: string | null, cacheControl?: string) =>
  videoMediaResponse(footageKey(id), "video/mp4", rangeHeader, cacheControl);

/** ffmpeg needs a path, so `work` gets a temporary copy that is removed afterwards. */
const withTempClip = async <T>(id: string, bytes: Uint8Array, work: (file: string) => Promise<T>) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-footage-"));
  try {
    const file = path.join(dir, `${id}.mp4`);
    await writeFile(file, bytes);
    return await work(file);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** Runs `work` on a local copy of the stored clip. */
export const withFootageFile = async <T>(id: string, work: (file: string) => Promise<T>) => {
  const bytes = await readVideoMedia(footageKey(id));
  if (!bytes) throw new Error("This video has no filmed clip.");
  return withTempClip(id, bytes, work);
};

export const saveFootage = async (id: string, bytes: Uint8Array) => {
  await withTempClip(assertVideoId(id), bytes, async (file) => {
    try {
      await prepareFootageForSeeking(file);
    } catch (error) {
      console.error("Could not prepare footage for seeking. The clip will still play.", error);
    }
    await putVideoMedia(footageKey(id), new Uint8Array(await readFile(file)), "video/mp4");
    try {
      const { extractScrubFrames } = await import("./scrub-frames");
      await extractScrubFrames(id, file);
    } catch (error) {
      console.error("Could not build scrub frames. Dragging the playhead may feel slow.", error);
    }
    try {
      const { storeLastFrame } = await import("./last-frame");
      await storeLastFrame(id, file);
    } catch (error) {
      console.error("Could not save the last frame. A follow-up video can't start on it yet.", error);
    }
    try {
      const { extractWaveform } = await import("./waveform");
      const source = await readVideoMedia(sourceFootageKey(id));
      if (source) {
        const sourceFile = path.join(path.dirname(file), "source.mp4");
        await writeFile(sourceFile, source);
        await extractWaveform(id, sourceFile);
      } else {
        await extractWaveform(id, file);
      }
    } catch (error) {
      console.error("Could not build a waveform. The sound lane may stay empty.", error);
    }
  });
};

/** Saves the clean take and the fitted voice, then returns a mix for playback. */
export const storeVoiced = async (
  jobId: string,
  footage: Uint8Array,
  speech: Uint8Array,
  durationSec: number,
  options: { voiceOnly?: boolean } = {},
) => {
  const id = assertVideoId(jobId);
  const fitted = await fitNarration(speech, durationSec);
  const mixed = await mixNarration(footage, speech, durationSec, options.voiceOnly === true);
  await saveSourceFootage(id, footage);
  await putVideoMedia(voiceMediaKey(id), fitted, "audio/mpeg");
  return mixed;
};

const saveSourceFootage = async (id: string, bytes: Uint8Array) => {
  await withTempClip(id, bytes, async (file) => {
    try {
      await prepareFootageForSeeking(file);
    } catch (error) {
      console.error("Could not prepare the clean footage for seeking. The clip will still play.", error);
    }
    await putVideoMedia(sourceFootageKey(id), new Uint8Array(await readFile(file)), "video/mp4");
  });
};

export interface FootageRequest {
  prompt: string;
  format: VideoFormat;
  length: number;
  /** Video-model slug from GENERATION_MODELS. */
  model: string;
  /** Preferred resolution. Falls back to the model's default when unsupported. */
  resolution?: string;
  /** Start-frame data URL for image-to-video. */
  imageDataUrl?: string;
  /** Audio or video references for models that accept them. */
  inputReferences?: Record<string, unknown>[];
  /** When set, overrides the model's own audio default. Lyrics clips stay silent. */
  generateAudio?: boolean;
  /** The voice track a talking-head model lip-syncs the picture to. */
  audioUrl?: string;
}

export interface FootageClip {
  durationSec: number;
  bytes: Uint8Array;
}

const MODEL_NAMES = new Intl.ListFormat("en", { type: "disjunction" }).format(
  GENERATION_MODELS.map((model) => model.name),
);

/**
 * Sends the prompt to the model's provider (OpenRouter, Google, or Kling) and returns the mp4 bytes.
 * Duration is snapped to a length the model accepts.
 * There is no time limit. A missing reply does not end the job.
 * The provider decides when the clip is done.
 * `onSubmitted` runs after the provider accepts the clip and before the wait,
 * so the id can be saved even if this process stops.
 * `shouldContinue` is checked between polls so a canceled job can stop waiting.
 * A database error inside that check does not cancel the wait.
 * `onReport` gets the step and percent the provider sends while it films, when it sends any.
 */
export const renderFootage = async (
  input: FootageRequest,
  shouldContinue: () => Promise<boolean> = async () => true,
  onSubmitted?: (providerJobId: string, provider: VideoProvider) => Promise<void>,
  onReport?: OnClipReport,
): Promise<FootageClip> => {
  const model = generationModelBySlug(input.model);
  if (!model) {
    throw new Error(`Pick ${MODEL_NAMES}. Those are the video models.`);
  }
  if (!model.aspectRatios.includes(input.format)) {
    throw new Error(`${model.name} does not film ${input.format} video.`);
  }

  const duration = clipDuration(input.length, model.durations);
  const resolution =
    input.resolution && model.resolutions.includes(input.resolution)
      ? input.resolution
      : clipResolution(model.resolutions);
  const providerJobId =
    model.provider === "google"
      ? await submitGeminiVideo({
          model: model.slug,
          prompt: input.prompt,
          duration,
          resolution,
          aspectRatio: input.format,
          imageDataUrl: input.imageDataUrl,
          inputReferences: input.inputReferences,
        })
      : model.provider === "kling"
        ? await submitKlingVideo({
            model: model.slug,
            prompt: input.prompt,
            duration,
            resolution,
            aspectRatio: input.format,
            generateAudio: input.generateAudio ?? model.audio,
            imageDataUrl: input.imageDataUrl,
            inputReferences: input.inputReferences,
          })
        : model.talkingHead
          ? await submitJob(talkingHeadRequest(model.slug, resolution, input))
          : await submitJob({
          model: model.slug,
          prompt: input.prompt,
          duration,
          resolution,
          aspect_ratio: input.format,
          // Silent models have no generate_audio option, so it is left out for them.
          ...(model.audio ? { generate_audio: input.generateAudio ?? true } : {}),
          ...(input.imageDataUrl
            ? {
                frame_images: [
                  {
                    type: "image_url",
                    image_url: { url: input.imageDataUrl },
                    frame_type: "first_frame",
                  },
                ],
              }
            : {}),
          ...(input.inputReferences?.length && !(model.noFrameWithReferences && input.imageDataUrl)
            ? { input_references: input.inputReferences }
            : {}),
        });
  if (onSubmitted) {
    try {
      await onSubmitted(providerJobId, model.provider);
    } catch (error) {
      console.error("Could not save the video job id", error);
    }
  }
  const bytes = await finishFootage(providerJobId, model.provider, shouldContinue, onReport);
  // A talking head runs as long as its voice track, which the caller measures.
  return { durationSec: model.talkingHead ? input.length : duration, bytes };
};

const talkingHeadRequest = (slug: string, resolution: string, input: FootageRequest) => {
  if (!input.imageDataUrl) throw new Error("Add the picture that should speak.");
  if (!input.audioUrl) throw new Error("There is no voice track to speak.");
  return talkingHeadBody({
    model: slug,
    prompt: input.prompt,
    resolution,
    imageUrl: input.imageDataUrl,
    audioUrl: input.audioUrl,
  });
};

export type OnClipReport = (providerJobId: string, report: ClipReport) => Promise<void>;

/** Keeps polling a video that was already submitted to `provider`. Only OpenRouter reports progress. */
export const finishFootage = async (
  providerJobId: string,
  provider: VideoProvider,
  shouldContinue: () => Promise<boolean> = async () => true,
  onReport?: OnClipReport,
) => {
  if (provider === "google") return finishGeminiVideo(providerJobId, shouldContinue);
  if (provider === "kling") return finishKlingVideo(providerJobId, shouldContinue);
  await waitForJob(providerJobId, shouldContinue, onReport);
  return downloadJob(providerJobId);
};

const apiKey = () => {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set");
  return key;
};

export const submitOpenRouterVideoJob = async (body: Record<string, unknown>) =>
  submitJob(body);

export const downloadOpenRouterVideoJob = async (jobId: string) => downloadJob(jobId);

const submitJob = async (body: Record<string, unknown>) => {
  let misses = 0;
  while (true) {
    try {
      const response = await fetch(`${API}/videos`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (isRetryableStatus(response.status)) throw new Error(`Video request failed (${response.status}).`);
      if (!response.ok) throw new ModelDeclined(await errorMessage(response));
      const job = (await response.json()) as { id?: string };
      if (!job.id) throw new Error("The video model did not start a job.");
      return job.id;
    } catch (error) {
      if (error instanceof ModelDeclined) throw error;
      misses += 1;
      logMiss(misses, "The video model has not accepted the clip yet. Still trying.", error);
      await sleep();
    }
  }
};

const waitForNextPoll = async (shouldContinue: () => Promise<boolean>) => {
  for (let check = 0; check < OPENROUTER_POLL_CHECKS; check += 1) {
    await stopIfCanceled(shouldContinue);
    await sleep(OPENROUTER_CHECK_MS);
  }
};

const waitForJob = async (jobId: string, shouldContinue: () => Promise<boolean>, onReport?: OnClipReport) => {
  let misses = 0;
  let reported = "";
  while (true) {
    await stopIfCanceled(shouldContinue);
    try {
      const response = await fetch(`${API}/videos/${jobId}`, {
        headers: { Authorization: `Bearer ${apiKey()}` },
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      const job = (await response.json()) as { status?: string; error?: unknown; status_detail?: unknown; progress?: unknown };
      if (job.status === "completed") return;
      if (job.status === "failed" || job.status === "cancelled" || job.status === "expired") {
        throw new ModelDeclined(messageFrom(job.error) || `Video generation ${job.status}.`);
      }
      misses = 0;
      const report = readClipReport(job);
      const next = JSON.stringify(report);
      if (onReport && next !== reported && next !== "{}") {
        reported = next;
        // Progress is only for show, so failing to save it never touches the clip.
        await onReport(jobId, report).catch((error) => console.error("Could not save the clip's progress", error));
      }
    } catch (error) {
      if (error instanceof ModelDeclined || error instanceof FootageStopped) throw error;
      misses += 1;
      logMiss(misses, "The video model has not replied. Still waiting.", error);
    }
    await waitForNextPoll(shouldContinue);
  }
};

const downloadJob = async (jobId: string) => {
  let misses = 0;
  while (true) {
    try {
      const response = await fetch(`${API}/videos/${jobId}/content`, {
        headers: { Authorization: `Bearer ${apiKey()}` },
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      const type = response.headers.get("content-type") ?? "";
      if (type.includes("application/json")) throw new Error(await errorMessage(response));
      return checkVideoBytes(new Uint8Array(await response.arrayBuffer()));
    } catch (error) {
      if (error instanceof FootageStopped) throw error;
      misses += 1;
      logMiss(misses, "The video file is not back yet. Still waiting.", error);
      await sleep();
    }
  }
};

/** A dropped connection or a renderer failure, written for the video page. Model errors keep their own text. */
export const footageErrorMessage = (error: unknown) => {
  if (error instanceof TypeError && (error.message === "fetch failed" || error.message === "terminated")) {
    return "Couldn't reach the video model. Try again.";
  }
  // The renderer's own words (a localhost address, a timeout) go to the log, not to the person.
  if (isRendererError(error)) {
    console.error("The render failed", error);
    return RENDER_FAILED_MESSAGE;
  }
  // Seedance refused a face that slipped past the checks: say what to do instead of its raw error.
  if (error instanceof Error && isSeedanceFaceRefusal(error.message)) return SEEDANCE_FACE_MESSAGE;
  return error instanceof Error ? error.message : "The video didn't finish.";
};
