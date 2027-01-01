import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { hasOpenRouterKey } from "@/lib/ai/openrouter";
import { db } from "@/lib/db";
import { appendAtMainTrackEnd } from "@/lib/editor/append-shot";
import { applyProjectEdit, getProjectForUser, rememberProjectExport } from "@/lib/editor/projects";
import { renderEditProject } from "@/lib/editor/render";
import { timelineDurationInFrames } from "@/lib/editor/schema";
import { saveVideoForJob } from "@/lib/videos";
import { composeSong } from "@/lib/music/compose";
import { signedGetUrl } from "@/lib/storage/s3";
import { isImageKey } from "@/lib/storage/upload-key";
import { songMediaKey, songSliceKey, readStoredSong, type StoredSong } from "@/lib/music/song";
import { extractSongBrief } from "@/lib/music/song-brief";
import { normalizeCuts, planShotsFromCuts, planSongSections, songReferences, splitLyricSections, type SongShot } from "@/lib/music/song-plan";
import { readSongDraft, readSongDraftAudio } from "@/lib/music/song-draft";
import { singAs } from "@/lib/music/sing-as";
import { narrationAudio, resolveCharacterVoice, speakFittedBeats, speakSkitVoice } from "@/lib/voice/speak";
import { clipFinishData, clipStartData } from "./clip-timing";
import { DEMO_FACTS, DEMO_PLAN, DEMO_QUOTES } from "./demo";
import { finishFootage, footageErrorMessage, FootageStopped, renderFootage, saveFootage, storeVoiced, type FootageRequest, type OnClipReport } from "./footage";
import { progressFor, readJobInput, type VoiceResult } from "./job-status";
import { markVideoJobProgress, transitionVideoJob } from "./jobs";
import { deleteVideoMedia, putVideoMedia, readVideoMedia, signedVideoMediaUrl } from "./media-store";
import { footageFromPrepared, prepareModeJob, referenceImageDataUrl, resolveJobPreset, type PreparedJob } from "./mode-prepare";
import { NO_ON_SCREEN_TEXT } from "./on-screen-text";
import { clipDuration, clipResolution, generationModelBySlug, isVideoProvider, type VideoProvider } from "./models";
import { CLIP_ATTEMPTS, clipFailureAction, MODEL_CHOICE_CODE, ModelChoiceNeeded, providerMessageOf } from "./model-choice";
import { lyricsClipDurations, singerModelsFor } from "./singer-models";
import { modeNeedsUpload, videoModeById } from "./modes";
import { buildScenePlan, normalizePlan, runResearch, writeScript } from "./pipeline";
import { dimensionsFor, FPS, VIDEO_FORMATS, type ScenePlan, type VideoFormat, type VideoRecord } from "./schema";
import { shouldHoldAfterClip } from "./job-stages";
import { mediaSeconds, talkingHeadAudioKey, talkingHeadAudioUrl, talkingHeadSpeech } from "./talking-head";
import { AUTO_PRESET_ID, withVisualStyle } from "./presets";
import { filmSecondsFor } from "./shot-plan";
import { isStitchedMode, planSegments, readStitchPlan, segmentMediaKey } from "./segments";
import { seedanceFrameDataUrl } from "@/lib/images/seedance-still";
import { isSeedanceFaceRefusal, isSeedanceModel } from "./seedance-guard";
import { assembleSongVideo, clipSpeechMp3, lastFrameDataUrl, layAudioAt, muteClip, normalizeLoudness, shownToFinishLine, sliceSong, stitchClips } from "./stitch";
import { hasScribe, transcribeWords } from "@/lib/ai/scribe";
import { elevenSoundEffect } from "@/lib/production/adapters/elevenlabs";
import { continuationPrompt, usesSmoothTransitions } from "./transitions";
import { skitBeats, skitPlanHasSound, spokenShotSeconds, skitSpeechFor, skitVoiceLines, type SkitSpeech } from "./skit";
import { voiceBeatTimings } from "./beat-text";
import { writeBeats } from "./beats";
import { composeCaptions } from "./compose/captions";
import { composeGraphics } from "./graphics/compose";
import { isVoicedGraphicsJob } from "./graphics/options";
import { composeLayout } from "./layout/compose";
import { LAYOUT_JOB_MODE } from "./layout/styles";
import { composeEdit } from "./compose/edit";
import { composeLoop } from "./compose/loop";
import { composeStills } from "./compose/stills";
import { finishKlingVideo, hasKlingKey, submitKlingSwap, submitKlingSwapEdit } from "./kling-footage";
import {
  DEFAULT_SWAP_ORIENTATION,
  MAX_SWAP_CHARACTERS,
  isSwapOrientation,
  swapEditDuration,
  swapEditPrompt,
  swapEngineForModel,
  swapMethodForModel,
  swapMovesPrompt,
  swapPartCount,
  swapPartLimit,
  swapResolutionFor,
  type SwapMethod,
  type SwapOrientation,
} from "./swap";
import { swapEditVideoUrl, swapPictureUrl } from "./compose/swap-source";
import { revoiceVideo } from "./compose/swap-voice";
import { cutUpload } from "./compose/clip-cut";
import { planSwapParts, swapPartKey, swapPartTaskSeconds, swapPartUrls } from "./compose/swap-parts";
import { WORKER_HANDOFF } from "@/lib/jobs/dispatch";
import { EDIT_REVIEW_MODE } from "@/lib/editor/review";
import { runEditReview } from "@/lib/editor/review-job";
import { isStillRunning, renderInTurn, readyRecord, titleFromPrompt, type JobInput } from "./worker-support";
import { makeTwinVideo, TwinStopped } from "@/lib/twin/film";

/** One under the images band, so skipped script and image steps stay unchecked. */
const FILMING_PROGRESS = progressFor("images") - 1;
/** Where a swap sits while its speech is re-voiced, after the model is done. */
const RENDER_PROGRESS = 90;

/** One promise per video, so several can film at once. Kept here so a finished request does not drop a long render. */
const runs = new Map<string, Promise<void>>();

const track = (jobId: string, run: Promise<void>) => {
  const existing = runs.get(jobId);
  if (existing) return existing;
  const wrapped = run.finally(() => {
    if (runs.get(jobId) === wrapped) runs.delete(jobId);
  });
  runs.set(jobId, wrapped);
  return wrapped;
};

/**
 * Starts this video now. A video this process is already filming is left alone.
 * Continuing with another model marks the job running first, so that case films the running job instead of trying to queue it again.
 */
export const startVideoJob = (userId: string, jobId: string) => {
  const existing = runs.get(jobId);
  if (existing) return existing;
  return track(
    jobId,
    (async () => {
      const job = await db.videoJob.findFirst({ where: { id: jobId, userId }, select: { status: true } });
      if (job?.status === "running") return filmRunningJob(userId, jobId);
      return filmQueuedJob(userId, jobId);
    })(),
  );
};

/**
 * Starts every open video this process is not already filming.
 * A video OpenRouter already accepted is polled. One that never left is submitted.
 */
export const resumeOpenVideos = async (userId: string) => {
  const jobs = await db.videoJob.findMany({
    where: { userId, status: { in: ["queued", "running"] } },
    include: { providerJobs: { orderBy: { createdAt: "desc" } } },
  });
  for (const job of jobs) if (isFreeToTake(job)) resumeLoadedJob(job);
};

/**
 * How long a running video can go without a heartbeat before another process may take it over.
 * A minute past the stall mark the progress page shows, so a live process always heartbeats first.
 */
export const RUNNING_TAKEOVER_MS = 3 * 60 * 1000;

/** Queued, or running with no recent heartbeat from any process. */
const isFreeToTake = (job: { status: string; heartbeatAt: Date | null }) =>
  job.status === "queued" || !job.heartbeatAt || Date.now() - job.heartbeatAt.getTime() > RUNNING_TAKEOVER_MS;

/**
 * For a page checking on a video: picks it back up only when no process is working on it,
 * so the web server and the worker never film the same video at once.
 */
export const resumeVideoJobIfFree = async (userId: string, jobId: string) => {
  if (runs.has(jobId)) return;
  const job = await db.videoJob.findFirst({
    where: { id: jobId, userId, status: { in: ["queued", "running"] } },
    include: { providerJobs: { orderBy: { createdAt: "desc" } } },
  });
  if (job && isFreeToTake(job)) resumeLoadedJob(job);
};

type OpenJob = Prisma.VideoJobGetPayload<{ include: { providerJobs: true } }>;

const resumeLoadedJob = (job: OpenJob) => {
  const { userId } = job;
  if (runs.has(job.id)) return;
  // A swap and a Twin Video are not footage models. Their own runners resume the task they already started.
  const ownRunner = readJobInput(job.input).mode;
  if (ownRunner === "swap" || ownRunner === "twin") {
    track(job.id, job.status === "running" ? filmRunningJob(userId, job.id) : filmQueuedJob(userId, job.id));
    return;
  }
  const provider = job.providerJobs.find((row) => row.status === "in_progress" || row.status === "pending");
  if (job.status === "running" && provider) {
    if (resumesAsSegments(job)) {
      track(job.id, filmRunningJob(userId, job.id));
      return;
    }
    track(job.id, finishKnownFootage(userId, job.id, provider.providerJobId, provider.provider));
    return;
  }
  if (job.status === "running") {
    track(job.id, filmRunningJob(userId, job.id));
    return;
  }
  track(job.id, filmQueuedJob(userId, job.id));
};

/** Videos this process is making right now. */
export const activeRunCount = () => runs.size;

/**
 * For the worker process: picks up every queued video, plus running ones no process has touched
 * for `staleMs`. A running video with a fresh heartbeat belongs to another process and is left alone.
 * Returns how many it started.
 */
export const pickUpOpenVideos = async (staleMs: number, limit = 10) => {
  const jobs = await findOpenVideosToPickUp(staleMs, limit);
  let started = 0;
  for (const job of jobs) {
    if (job.triggerRunId === WORKER_HANDOFF) {
      // Claimed by clearing the mark, so two workers never both take a handed-off video.
      const claimed = await db.videoJob.updateMany({ where: { id: job.id, triggerRunId: WORKER_HANDOFF }, data: { triggerRunId: null } });
      if (claimed.count !== 1) continue;
    }
    resumeLoadedJob(job);
    started += 1;
  }
  return started;
};

/** What pickUpOpenVideos would start, without starting anything. */
export const findOpenVideosToPickUp = (staleMs: number, limit = 10) => {
  const stale = new Date(Date.now() - staleMs);
  return db.videoJob.findMany({
    where: {
      id: { notIn: [...runs.keys()] },
      OR: [
        { status: "queued" },
        { status: "running", triggerRunId: WORKER_HANDOFF },
        { status: "running", OR: [{ heartbeatAt: null }, { heartbeatAt: { lt: stale } }] },
      ],
    },
    include: { providerJobs: { orderBy: { createdAt: "desc" } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
};

/** Lets another worker take these videos straight away instead of waiting for them to look stalled. */
export const releaseRuns = async () => {
  const ids = [...runs.keys()];
  if (ids.length === 0) return 0;
  const released = await db.videoJob.updateMany({ where: { id: { in: ids }, status: "running" }, data: { heartbeatAt: null } });
  return released.count;
};

/** Resolves once every video this process is making has stopped or finished. */
export const settleRuns = () => Promise.allSettled([...runs.values()]);

/** Picks what makes this job. A queued job and a restarted one take the same path. */
const runJob = async (userId: string, jobId: string, input: JobInput) => {
  if (input.mode === "editor-export") return filmEditorExport(userId, jobId, input);
  if (input.mode === EDIT_REVIEW_MODE) return runEditReview(userId, jobId);
  if (input.mode === "edit") return composeEdit(userId, jobId, input);
  if (input.mode === "captions") return composeCaptions(userId, jobId, input);
  // Twin Video uses sync.so, not OpenRouter, and has no demo: the request is turned down without a sync.so key.
  if (input.mode === "twin") return filmTwin(userId, jobId, input);
  if (!hasOpenRouterKey()) return filmDemo(userId, jobId, input);
  if (input.mode === LAYOUT_JOB_MODE) return composeLayout(userId, jobId, input);
  if (input.media === "stills") return composeStills(userId, jobId, input);
  if (input.media === "loop") return composeLoop(userId, jobId, input);
  if (isVoicedGraphicsJob(input)) return composeGraphics(userId, jobId, input);
  if (input.mode === "motion-graphics") return filmMotion(userId, jobId, input);
  if (input.mode === "swap") return filmSwap(userId, jobId, input);
  return filmWithModel(userId, jobId, input);
};

const filmQueuedJob = async (userId: string, jobId: string) => {
  try {
    await transitionVideoJob(jobId, "running");
  } catch {
    return;
  }

  const job = await db.videoJob.findFirst({ where: { id: jobId, userId } });
  if (!job || job.status !== "running") return;
  const input = readJobInput(job.input);

  try {
    if (!isFormat(input.format) || !input.model || input.length < 2) {
      throw new Error("This queued video is missing a model, format, or length.");
    }
    const mode = input.mode ? videoModeById(input.mode) : null;
    // Captioning a finished video uses that video, not an upload.
    if (mode && modeNeedsUpload(mode) && !mode.uploadOptional && !input.mediaKey && !input.captioning) {
      throw new Error("Upload a file for this mode.");
    }

    await runJob(userId, jobId, toJobInput(input));
  } catch (error) {
    if (error instanceof FootageStopped) return;
    if (await askForAnotherModel(userId, jobId, input.model, error)) return;
    if (leaveRunningOnSilence(jobId, error)) return;
    if (!(await isStillRunning(userId, jobId))) return;
    const message = footageErrorMessage(error);
    await failOpenClips(jobId, input.model);
    await saveFailedVideo(userId, jobId, input, message);
    await transitionVideoJob(jobId, "failed", { error: message });
  }
};

const filmRunningJob = async (userId: string, jobId: string) => {
  const job = await db.videoJob.findFirst({ where: { id: jobId, userId } });
  if (!job || job.status !== "running") return;
  const input = readJobInput(job.input);
  if (!isFormat(input.format) || !input.model || input.length < 2) return;
  try {
    await runJob(userId, jobId, toJobInput(input));
  } catch (error) {
    if (error instanceof FootageStopped) return;
    if (await askForAnotherModel(userId, jobId, input.model, error)) return;
    if (leaveRunningOnSilence(jobId, error)) return;
    if (!(await isStillRunning(userId, jobId))) return;
    const message = footageErrorMessage(error);
    await failOpenClips(jobId, input.model);
    await saveFailedVideo(userId, jobId, input, message);
    await transitionVideoJob(jobId, "failed", { error: message });
  }
};

/** Three tries are used up. Pause with the filmed clips kept, and wait for another model. */
const askForAnotherModel = async (userId: string, jobId: string, model: string, error: unknown) => {
  if (!(error instanceof ModelChoiceNeeded)) return false;
  if (!(await isStillRunning(userId, jobId))) return true;
  await failOpenClips(jobId, model);
  try {
    await transitionVideoJob(jobId, "paused", {
      error: error.message,
      errorDetail: { code: MODEL_CHOICE_CODE, ...(error.providerMessage ? { providerMessage: error.providerMessage } : {}) },
    });
  } catch (cause) {
    console.error("Could not pause the video for another model", cause);
  }
  return true;
};

const filmEditorExport = async (userId: string, jobId: string, input: JobInput) => {
  if (!input.projectId) throw new Error("This export is missing its edit.");
  const project = await getProjectForUser(userId, input.projectId);
  if (!project) throw new Error("That edit was not found.");
  const renderedVersion = project.version;
  // The step stays empty while another render is running, which the page words as waiting its turn.
  await renderInTurn(userId, jobId, async () => {
    if (!(await markVideoJobProgress(jobId, "render", 10))) throw new FootageStopped();
    await renderEditProject(userId, jobId, project.timeline);
  });
  if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();
  const length = Math.max(2, Math.round(timelineDurationInFrames(project.timeline) / FPS));
  const plan = footagePlan(project.title, length, project.title);
  await saveVideoForJob(userId, {
    ...readyRecord(jobId, { ...input, length }, plan, length, false),
    title: project.title,
    parentVideoId: project.sourceVideoId,
    editProjectId: project.id,
  });
  if (!(await isStillRunning(userId, jobId))) return;
  await markVideoJobProgress(jobId, "finalize", 100);
  await transitionVideoJob(jobId, "succeeded", {
    outputUrl: `/api/videos/${jobId}/file`,
    error: null,
  });
  await rememberProjectExport(userId, project.id, jobId, renderedVersion).catch((error) => {
    console.error("Could not remember the finished export", error);
  });
};

const filmWithModel = async (userId: string, jobId: string, input: JobInput) => {
  const model = generationModelBySlug(input.model);
  if (!model) throw new Error("Pick a video model.");
  const job = await db.videoJob.findFirst({ where: { id: jobId, userId }, select: { artifacts: true } });
  const saved = readStitchPlan(job?.artifacts);
  if (input.mode === "lyrics" && (readStoredSong(job?.artifacts) || !saved)) {
    await filmSongVideo(userId, jobId, input);
    return;
  }
  if (!saved && !(await markVideoJobProgress(jobId, "script", 10))) return;
  const stitch = isStitchedMode(input.mode);
  // Planned shots, and a skit's beats, set the clips.
  const approvedCuts = (input.mode === "prompt" || input.mode === "skit") && input.cuts && input.cuts.length > 0 ? input.cuts : null;
  const segments =
    saved?.segments ??
    (approvedCuts
      ? approvedCuts.map((cut) => cut.seconds)
      : stitch
        ? planSegments(input.length, model.durations, input.clips)
        : [clipDuration(input.length, model.durations)]);
  const prepared = await prepareModeJob(userId, {
    ...input,
    segments: stitch && segments.length > 1 ? segments : undefined,
    existingBeats: saved?.beats,
    existingSpoken: readSpoken(job?.artifacts),
    existingSpokenBeats: readSpokenBeats(job?.artifacts),
    cuts: approvedCuts ?? undefined,
    brief: input.brief,
    attachmentRoles: input.attachmentRoles,
    existingStillKey: readStillKey(job?.artifacts),
  });
  if (prepared.spoken) await rememberSpoken(jobId, job?.artifacts, prepared.spoken, prepared.spokenBeats);
  // A skit's drawn character is kept, so a retried shot is filmed from the same picture.
  if (prepared.stillKey && input.mode === "skit") await rememberStillKey(jobId, prepared.stillKey);
  if (model.talkingHead) {
    await filmTalkingHead(userId, jobId, input, prepared);
    return;
  }
  // A skit's voice is read first, in one take, and each shot is filmed to run while its line is heard.
  const skitVoice = input.mode === "skit" ? await skitVoiceFor(userId, jobId, input, prepared, model.durations) : null;
  if (skitVoice) {
    const filmed = saved?.segments.length === skitVoice.spans.length
      ? saved.segments
      : skitVoice.spans.map((span, index) => filmSecondsFor(Math.ceil(skitShotSeconds(input, model, skitVoice, span, index)), model.durations));
    await filmSegments(userId, jobId, input, prepared, filmed, skitVoice.audio, skitVoice.spans);
    return;
  }
  const speech = await speechForCuts(userId, input, prepared, segments.length > 0 ? segments : [input.length]);
  if (prepared.reuseUploadAsFootage && prepared.mediaBytes) {
    await storeClip(userId, jobId, input, input.length, prepared.mediaBytes, prepared.transcript ?? prepared.prompt);
    return;
  }
  if (stitch && segments.length > 1) {
    await filmSegments(userId, jobId, input, prepared, segments, speech);
    return;
  }
  if (!(await markVideoJobProgress(jobId, "videos", FILMING_PROGRESS))) return;
  const clip = await filmClipWithRetries(
    jobId,
    0,
    footageFromPrepared(prepared),
    () => isStillRunning(userId, jobId),
    null,
  );
  const voiced = speech ? await storeVoiced(jobId, clip.bytes, speech, clip.durationSec, voicing(input)) : clip.bytes;
  await storeClip(userId, jobId, input, clip.durationSec, voiced, prepared.spoken?.trim() || prepared.prompt);
};

const skitVoiceKey = (jobId: string) => `${jobId}.skit-voice.mp3`;

const readVoiceSpans = (artifacts: unknown) => {
  if (!artifacts || typeof artifacts !== "object" || Array.isArray(artifacts)) return [];
  const spans = (artifacts as Record<string, unknown>).voiceSpans;
  return Array.isArray(spans) && spans.every((span) => typeof span === "number" && span > 0) ? (spans as number[]) : [];
};

/**
 * The skit's voice and how long each shot is on screen. It's read once and kept, so a retried or
 * resumed skit films to the same take. Null when the character has no voice to read it.
 */
const skitVoiceFor = async (userId: string, jobId: string, input: JobInput, prepared: PreparedJob, durations: readonly number[]) => {
  const beats = skitBeats(input.prompt, durations);
  if (beats.length === 0) return null;
  const job = await db.videoJob.findUnique({ where: { id: jobId }, select: { artifacts: true } });
  const said = prepared.spokenBeats?.length === beats.length ? prepared.spokenBeats : beats.map((beat) => beat.say);
  const keptSpans = readVoiceSpans(job?.artifacts);
  if (keptSpans.length === beats.length) {
    const kept = await readVideoMedia(skitVoiceKey(jobId));
    if (kept) return { audio: kept, spans: keptSpans, said, pauses: beats.map((beat) => beat.pause) };
  }
  const lines = skitVoiceLines(
    beats.map((beat, index) => ({ ...beat, say: said[index] ?? beat.say })),
    input.skitPlan,
  );
  const voice = await speakSkitVoice(userId, input.characterId, lines, input.voiceId);
  if (!voice) return null;
  await putVideoMedia(skitVoiceKey(jobId), voice.audio, "audio/mpeg");
  const current =
    job?.artifacts && typeof job.artifacts === "object" && !Array.isArray(job.artifacts) ? (job.artifacts as Record<string, unknown>) : {};
  await db.videoJob.update({ where: { id: jobId }, data: { artifacts: { ...current, voiceSpans: voice.spans } } });
  return { ...voice, said, pauses: beats.map((beat) => beat.pause) };
};

/**
 * Seconds to film a skit's shot. A model that says the line itself films as long as the plan gave it,
 * or as long as an unhurried read and the action take, and never shorter than the character's own reading.
 * Otherwise the reading sets it.
 */
const skitShotSeconds = (
  input: JobInput,
  model: { audio: boolean },
  voice: { said: readonly string[]; pauses: readonly number[] },
  span: number,
  index: number,
) => {
  if (!model.audio) return span;
  const plan = input.skitPlan?.length === voice.said.length ? input.skitPlan[index] : undefined;
  const needs = plan?.seconds ?? spokenShotSeconds(voice.said[index] ?? "", voice.pauses[index] ?? 0, plan?.hold ?? 0);
  return Math.max(span, needs);
};

/** Tells the video model how much of a shot is used, when it's filmed longer than it's shown. */
const shownFor = (prompt: string, shown: number | undefined, filmed: number) =>
  shown && shown < filmed - 0.25
    ? `${prompt}\nTiming: only the first ${shown.toFixed(1)} seconds are used. The whole action plays out in that time.`
    : prompt;

/**
 * A skit's shots make their own sound; only the character's voice is kept over them, unless its
 * plan gave some shots a sound effect. Then those shots keep theirs (the rest are muted) under the voice.
 */
const voicing = (input: { mode?: string; skitPlan?: { sound: string }[] }) => ({
  voiceOnly: input.mode === "skit" && !skitPlanHasSound(input.skitPlan),
});

/** How a skit's character speaks on camera with this job's model, or null for any other video. */
const skitSpeechOf = (input: { mode?: string; model: string }): SkitSpeech | null =>
  input.mode === "skit" ? skitSpeechFor(generationModelBySlug(input.model)) : null;

/**
 * When the last word spoken in a clip ends, read from a transcript. Null when speech-to-text isn't set up,
 * the clip has no speech, or the transcript fails: the line's end is then found from the clip's pauses.
 */
const lastWordEndsAt = async (jobId: string, index: number, clip: Uint8Array) => {
  if (!hasScribe()) return null;
  try {
    const audio = await clipSpeechMp3(clip);
    if (!audio) return null;
    const { text, words } = await transcribeWords(audio);
    console.log("Skit shot said", { jobId, index, text });
    return words.at(-1)?.end ?? null;
  } catch (error) {
    console.error("Could not transcribe a skit shot. Finding its line's end from the pauses.", { jobId, index, error });
    return null;
  }
};

/** Whether the model says a skit's line itself, inside the clip, rather than mouthing it under a laid-on voice. */
const speaksInClip = (speech: SkitSpeech | null) => speech === "aloud" || speech === "reference";

/** Whether this clip keeps its own sound. A skit keeps it where the model speaks the line inside the clip. */
const keepsClipSound = (input: { mode?: string; model: string }) => {
  const speech = skitSpeechOf(input);
  return speech === null || speaksInClip(speech);
};

/** Each shot's start on the finished skit, in seconds. */
const shotStarts = (shown: readonly number[]) => shown.map((_, index) => shown.slice(0, index).reduce((sum, part) => sum + part, 0));

/** The finished skit at the loudness social feeds play at. If that fails, the mix is kept as it is. */
const atSocialLoudness = async (jobId: string, video: Uint8Array) => {
  try {
    return await normalizeLoudness(video);
  } catch (error) {
    console.error("Could not set the skit's loudness; keeping its mix.", { jobId, error });
    return video;
  }
};

/** How far a skit's sound effects are turned down, so they sit under the voice rather than on it. */
const SFX_GAIN_DB = -10;

/** The plan's sound effects, made by ElevenLabs, each placed on its moment in its shot. A sound that fails is left out. */
const skitSoundEffects = async (jobId: string, input: JobInput, shown: number[]) => {
  const starts = shotStarts(shown);
  const sounds = await Promise.all(
    (input.skitPlan ?? []).map(async (shot, index) => {
      const prompt = shot.sound.trim();
      if (!prompt || shown[index] === undefined) return null;
      try {
        const bytes = await elevenSoundEffect(prompt, Math.min(2, Math.max(0.5, shown[index]!)), `${jobId}-sfx-${index}`);
        // On its frame, from the plan; older plans have no time, so a little into the shot.
        const at = typeof shot.soundAt === "number" ? shot.soundAt : Math.min(0.3, shown[index]! / 4);
        // Effects sit well under the voice: generated ones come in near full scale.
        return { bytes, atSec: starts[index]! + Math.min(Math.max(0, at), Math.max(0, shown[index]! - 0.2)), gainDb: SFX_GAIN_DB };
      } catch (error) {
        console.error(`Sound effect ${index + 1} left out.`, error);
        return null;
      }
    }),
  );
  return sounds.filter((sound) => sound !== null);
};

/**
 * A skit's finished picture and the voice to lay over it.
 * - Spoken by the model inside the clip: its speech is changed into the character's voice, keeping its
 *   timing, so the mouth matches. The video comes back already voiced (voice null), with the model's
 *   own sound effects kept under it.
 * - Mouthed, by a model that makes no sound: the clips are silent; the plan's sound effects are laid in
 *   and the character's voice read goes over them.
 * If the spoken take can't be re-voiced (no speech found, or the service fails), the read voice is used.
 */
const skitFootage = async (userId: string, jobId: string, input: JobInput, stitched: Uint8Array, speech: Uint8Array, shown: number[]) => {
  if (speaksInClip(skitSpeechOf(input))) {
    const voice = await resolveCharacterVoice(userId, input.characterId, input.voiceId).catch(() => null);
    const revoiced = voice
      ? await revoiceVideo(stitched, voice.providerVoiceId).catch((error) => {
          console.error("Could not re-voice the skit; using the read voice.", { jobId, error });
          return null;
        })
      : null;
    if (revoiced) return { video: revoiced, voice: null };
  }
  return { video: await layAudioAt(stitched, await skitSoundEffects(jobId, input, shown)), voice: speech };
};

/** A reference to one shot's slice of the skit's voice, for a model that lip-syncs to audio. */
const lineAudioReference = async (jobId: string, index: number, speech: Uint8Array, startSec: number, seconds: number) => {
  try {
    const key = `${jobId}.skit-line-${index}.wav`;
    await putVideoMedia(key, await sliceSong(speech, startSec, seconds), "audio/wav");
    const url = await signedVideoMediaUrl(key);
    return url ? [{ type: "audio_url", audio_url: { url } }] : [];
  } catch (error) {
    console.error("Could not attach the line's audio", { jobId, index, error });
    return [];
  }
};

/**
 * Avatar 6 lip-syncs the picture to the voice track, so the voice is made first and sent with it.
 * The clip comes back with that speech as its sound, so nothing is laid over it afterwards.
 * The speech is stored, so a retried clip says exactly the same take.
 */
const filmTalkingHead = async (userId: string, jobId: string, input: JobInput, prepared: PreparedJob) => {
  if (prepared.stillKey) await rememberStillKey(jobId, prepared.stillKey, prepared.stillBrief);
  const speech =
    (await readVideoMedia(talkingHeadAudioKey(jobId))) ??
    (await talkingHeadSpeech(userId, input.characterId, prepared.spoken ?? "", input.voiceId));
  const audioUrl = await talkingHeadAudioUrl(jobId, speech);
  const speechSeconds = await mediaSeconds(speech, "mp3").catch(() => input.length);
  if (!(await markVideoJobProgress(jobId, "videos", FILMING_PROGRESS))) return;
  const clip = await filmClipWithRetries(
    jobId,
    0,
    { ...footageFromPrepared(prepared), length: Math.max(2, Math.round(speechSeconds)), audioUrl },
    () => isStillRunning(userId, jobId),
    null,
  );
  const seconds = await clipSeconds(clip.bytes, speechSeconds);
  await storeClip(userId, jobId, input, seconds, clip.bytes, prepared.spoken?.trim() || prepared.prompt);
};

/**
 * The character's own clips, lip-synced by sync.so to the script in their voice (lib/twin/film.ts).
 * The file comes back with the voice as its sound, as one continuous take, so every layout style takes it.
 */
const filmTwin = async (userId: string, jobId: string, input: JobInput) => {
  let made: Awaited<ReturnType<typeof makeTwinVideo>>;
  try {
    made = await makeTwinVideo(userId, jobId, input, () => isStillRunning(userId, jobId));
  } catch (error) {
    if (error instanceof TwinStopped) throw new FootageStopped();
    throw error;
  }
  await storeClip(userId, jobId, input, Math.max(1, Math.round(made.durationSec)), made.bytes, made.script);
};

/** Whole seconds the clip runs, measured from the file. */
const clipSeconds = async (bytes: Uint8Array, fallback: number) =>
  Math.max(1, Math.round(await mediaSeconds(bytes, "mp4").catch(() => fallback)));

const readStillKey = (artifacts: unknown) => {
  if (!artifacts || typeof artifacts !== "object" || Array.isArray(artifacts)) return undefined;
  const key = (artifacts as Record<string, unknown>).stillKey;
  return typeof key === "string" && isImageKey(key) ? key : undefined;
};

const rememberStillKey = async (jobId: string, stillKey: string, stillBrief?: unknown) => {
  const job = await db.videoJob.findUnique({ where: { id: jobId }, select: { artifacts: true } });
  if (readStillKey(job?.artifacts) === stillKey) return;
  const current =
    job?.artifacts && typeof job.artifacts === "object" && !Array.isArray(job.artifacts)
      ? (job.artifacts as Record<string, unknown>)
      : {};
  await db.videoJob.update({
    where: { id: jobId },
    data: { artifacts: JSON.parse(JSON.stringify({ ...current, stillKey, ...(stillBrief ? { stillBrief } : {}) })) },
  });
};

const filmMotion = async (userId: string, jobId: string, input: JobInput) => {
  if (!(await markVideoJobProgress(jobId, "script", 10))) return;
  const generateInput = {
    prompt: input.prompt,
    format: input.format,
    length: input.length,
    model: input.model,
  };
  if (input.tier === "ultra") {
    const { research, searchSources } = await runResearch(input.prompt, input.model);
    if (!(await markVideoJobProgress(jobId, "images", 40))) return;
    const { plan, lint } = await buildScenePlan(generateInput, research, searchSources);
    if (lint.errors[0]) throw new Error(lint.errors[0]);
    await saveVideoForJob(userId, {
      ...readyRecord(jobId, input, normalizePlan(plan, input.length), input.length, false),
      facts: research.facts,
      quotes: research.quotes,
      searchSources,
      unverifiedFactIds: lint.unverifiedFactIds,
    });
  } else {
    const plan = normalizePlan(await writeScript(generateInput), input.length);
    await saveVideoForJob(userId, readyRecord(jobId, input, plan, input.length, false));
  }
  if (!(await isStillRunning(userId, jobId))) return;
  await markVideoJobProgress(jobId, "finalize", 100);
  await transitionVideoJob(jobId, "succeeded", { outputUrl: null, error: null });
};

/** How long Kling may take to fetch the picture and the video after the task is sent. */
const SWAP_LINK_SECONDS = 2 * 60 * 60;

/**
 * Character swap: one Kling task. Replacing edits the video with Kling 3.0 Omni or 4.0. Copying the
 * moves uses Motion Control. A task this job already started is polled again instead of sent
 * twice, so a restart does not pay for a second swap.
 */
const filmSwap = async (userId: string, jobId: string, input: JobInput) => {
  const uploadKey = input.mediaKey;
  const pictureKeys = (input.referenceKeys ?? []).filter((key) => isImageKey(key)).slice(0, MAX_SWAP_CHARACTERS);
  if (!uploadKey || pictureKeys.length === 0) throw new Error("This character swap is missing its video or its picture.");
  if (!hasKlingKey()) throw new Error("Character swap isn't set up on this server.");
  if (!(await markVideoJobProgress(jobId, "videos", FILMING_PROGRESS))) return;
  // A video cut in the clip editor is cut here first; the swap then reads the cut like any upload.
  const videoKey = input.mediaRanges?.length ? await cutUpload(userId, jobId, uploadKey, input.mediaRanges) : uploadKey;
  const method = swapMethodForModel(input.model);
  const orientation = isSwapOrientation(input.orientation) ? input.orientation : DEFAULT_SWAP_ORIENTATION;
  if (swapPartCount(input.length, method, orientation) > 1) {
    return filmSwapParts(userId, jobId, input, { videoKey, pictureKeys, method, orientation });
  }
  const open = await db.providerJob.findFirst({
    where: { jobId, sceneIdx: 0, status: { in: ["pending", "in_progress"] } },
    orderBy: { startedAt: "desc" },
    select: { providerJobId: true },
  });
  let taskId = open?.providerJobId;
  if (!taskId) {
    const replace = swapMethodForModel(input.model) === "replace";
    const [imageUrls, videoUrl, names] = await Promise.all([
      swapPictureUrls(userId, jobId, replace ? pictureKeys : pictureKeys.slice(0, 1)),
      replace
        ? swapEditVideoUrl(userId, jobId, videoKey, SWAP_LINK_SECONDS)
        : signedGetUrl(videoKey, SWAP_LINK_SECONDS),
      castNames(userId, input),
    ]);
    const resolution = input.resolution || swapResolutionFor(input.tier);
    const keepSound = input.keepSound !== false;
    taskId = replace
      ? await submitKlingSwapEdit({
          engine: swapEngineForModel(input.model),
          imageUrls,
          videoUrl,
          prompt: swapEditPrompt(input.prompt, names, imageUrls.length),
          resolution,
          duration: swapEditDuration(input.length),
          keepSound,
        })
      : await submitKlingSwap({
          imageUrl: imageUrls[0]!,
          videoUrl,
          prompt: swapMovesPrompt(input.prompt, names[0] ?? null),
          orientation: isSwapOrientation(input.orientation) ? input.orientation : DEFAULT_SWAP_ORIENTATION,
          resolution,
          keepSound,
        });
    await rememberProviderJob(jobId, taskId, "kling", 0, input.model);
  }
  const bytes = await finishKlingVideo(taskId, () => isStillRunning(userId, jobId));
  await finishProviderClip(taskId, "completed", input.model);
  const finished = await withSwapSound(userId, jobId, input, bytes);
  await storeClip(userId, jobId, input, input.length, finished, "");
};

/**
 * Character swap of a video longer than one Kling task takes: the video is split into parts (joins on
 * its own scene cuts where one is close), every part is swapped at once with the same picture and prompt,
 * and the parts are joined back into one video before the voice is added.
 * Each finished part is saved, and each open task is remembered by part, so a restart neither pays for
 * a part twice nor loses one already made.
 */
const filmSwapParts = async (
  userId: string,
  jobId: string,
  input: JobInput,
  swap: { videoKey: string; pictureKeys: string[]; method: SwapMethod; orientation: SwapOrientation },
) => {
  const parts = await planSwapParts(userId, swap.videoKey, swapPartLimit(swap.method, swap.orientation));
  const replace = swap.method === "replace";
  const [stored, open] = await Promise.all([
    Promise.all(parts.map((_, index) => readVideoMedia(segmentKey(jobId, index)))),
    db.providerJob.findMany({
      where: { jobId, status: { in: ["pending", "in_progress"] } },
      select: { providerJobId: true, sceneIdx: true },
    }),
  ]);
  const tasks = new Map(open.map((row) => [row.sceneIdx, row.providerJobId]));
  const missing = parts.map((_, index) => index).filter((index) => !stored[index] && !tasks.has(index));
  if (missing.length > 0) {
    const [imageUrls, names, videoUrls] = await Promise.all([
      swapPictureUrls(userId, jobId, replace ? swap.pictureKeys : swap.pictureKeys.slice(0, 1)),
      castNames(userId, input),
      swapPartUrls(userId, jobId, swap.videoKey, parts, missing, swap.method, SWAP_LINK_SECONDS),
    ]);
    const resolution = input.resolution || swapResolutionFor(input.tier);
    const keepSound = input.keepSound !== false;
    for (const index of missing) {
      if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();
      const videoUrl = videoUrls.get(index)!;
      const taskId = replace
        ? await submitKlingSwapEdit({
            engine: swapEngineForModel(input.model),
            imageUrls,
            videoUrl,
            prompt: swapEditPrompt(input.prompt, names, imageUrls.length),
            resolution,
            duration: swapPartTaskSeconds(parts[index]!),
            keepSound,
          })
        : await submitKlingSwap({
            imageUrl: imageUrls[0]!,
            videoUrl,
            prompt: swapMovesPrompt(input.prompt, names[0] ?? null),
            orientation: swap.orientation,
            resolution,
            keepSound,
          });
      await rememberProviderJob(jobId, taskId, "kling", index, input.model);
      tasks.set(index, taskId);
    }
  }
  const clips = await Promise.all(
    parts.map(async (_, index) => {
      const saved = stored[index];
      if (saved) return saved;
      const taskId = tasks.get(index)!;
      const bytes = await finishKlingVideo(taskId, () => isStillRunning(userId, jobId));
      await finishProviderClip(taskId, "completed", input.model);
      await putVideoMedia(segmentKey(jobId, index), bytes, "video/mp4");
      return bytes;
    }),
  );
  if (!(await markVideoJobProgress(jobId, "render", RENDER_PROGRESS))) return;
  // Each part is trimmed back to its own length, which drops the frames held to fill Kling's whole seconds.
  const joined = await stitchClips(clips, parts.map((part) => part.seconds));
  const finished = await withSwapSound(userId, jobId, input, joined);
  await storeClip(userId, jobId, input, input.length, finished, "");
  await Promise.all(
    parts.flatMap((_, index) => [deleteVideoMedia(segmentKey(jobId, index)), deleteVideoMedia(swapPartKey(jobId, index))].map((done) => done.catch(() => undefined))),
  );
};

/** The swapped clip with the sound they asked for. Kling 4.0 always returns sound, so a silent swap is muted here. */
const withSwapSound = async (userId: string, jobId: string, input: JobInput, video: Uint8Array) => {
  if (input.keepSound === false) return muteClip(video);
  return revoices(input) ? withCharacterVoice(userId, jobId, input, video) : video;
};

/**
 * The swapped clip with its speech in the character's own voice. Kling only changes the picture, so the
 * person in the video still sounds like themselves until this runs. A character with no voice, a clip
 * with no speech, or a failed re-voice all keep the clip's own sound rather than losing the swap.
 */
const withCharacterVoice = async (userId: string, jobId: string, input: JobInput, video: Uint8Array) => {
  const voice = await resolveCharacterVoice(userId, input.characterId).catch(() => null);
  if (!voice) return video;
  if (!(await markVideoJobProgress(jobId, "render", RENDER_PROGRESS))) return video;
  try {
    const voiced = await revoiceVideo(video, voice.providerVoiceId);
    if (!voiced) console.info("The swap has no speech to re-voice; keeping its sound", { jobId });
    await rememberVoiceResult(jobId, { name: voice.name, outcome: voiced ? "added" : "no-speech" });
    return voiced ?? video;
  } catch (error) {
    console.error("Could not re-voice the swap; keeping its own sound", { jobId, error });
    await rememberVoiceResult(jobId, { name: voice.name, outcome: "failed" });
    return video;
  }
};

/** Stores how the re-voice went on the job, so the finished video can say so. */
const rememberVoiceResult = async (jobId: string, result: VoiceResult) => {
  try {
    const job = await db.videoJob.findUnique({ where: { id: jobId }, select: { artifacts: true } });
    const artifacts = job?.artifacts && typeof job.artifacts === "object" && !Array.isArray(job.artifacts) ? job.artifacts : {};
    await db.videoJob.update({
      where: { id: jobId },
      data: { artifacts: { ...(artifacts as Record<string, unknown>), characterVoice: { ...result } } as Prisma.InputJsonValue },
    });
  } catch (error) {
    console.error("Could not record the re-voice result", { jobId, error });
  }
};

/**
 * The swapped-in characters' names, in the order of their pictures, so each mention in the prompt can point
 * at the picture Kling sees. A picture with no saved character (one they attached) has no name.
 */
const castNames = async (userId: string, input: JobInput): Promise<(string | null)[]> => {
  const ids = input.cast?.length ? input.cast.map((member) => member.characterId) : input.characterId ? [input.characterId] : [];
  if (ids.length === 0) return [null];
  const rows = await db.character.findMany({ where: { userId, id: { in: ids } }, select: { id: true, name: true } });
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return ids.map((id) => names.get(id) ?? null);
};

/** Each character picture fitted for Kling, in order. */
const swapPictureUrls = (userId: string, jobId: string, keys: readonly string[]) =>
  Promise.all(keys.map((key, index) => swapPictureUrl(userId, jobId, key, SWAP_LINK_SECONDS, index)));

/** One voice can't speak for several people, so a swap with several characters keeps its own voices. */
const revoices = (input: JobInput) => input.keepSound !== false && input.characterVoice !== false && (input.cast?.length ?? 0) <= 1;

const finishKnownFootage = async (userId: string, jobId: string, providerJobId: string, provider: string) => {
  const job = await db.videoJob.findFirst({ where: { id: jobId, userId } });
  if (!job || job.status !== "running") return;
  const input = readJobInput(job.input);
  if (!isFormat(input.format) || !input.model) return;
  const model = generationModelBySlug(input.model);
  if (!model) return;
  try {
    if (readStitchPlan(job.artifacts)) {
      await filmWithModel(userId, jobId, toJobInput(input));
      return;
    }
    const bytes = await finishFootage(
      providerJobId,
      isVideoProvider(provider) ? provider : model.provider,
      () => isStillRunning(userId, jobId),
      rememberClipReport,
    );
    await finishProviderClip(providerJobId, "completed", input.model);
    const jobInput = toJobInput(input);
    const spoken = readSpoken(job.artifacts);
    // A talking head already speaks its voice track, and runs as long as it.
    const durationSec = model.talkingHead
      ? await clipSeconds(bytes, input.length)
      : clipDuration(input.length, model.durations);
    const speech = model.talkingHead ? null : await narrationAudio(userId, jobInput.characterId, spoken, jobInput.voiceId);
    const voiced = speech ? await storeVoiced(jobId, bytes, speech, durationSec, voicing(jobInput)) : bytes;
    await storeClip(userId, jobId, jobInput, durationSec, voiced, spoken || undefined);
  } catch (error) {
    if (error instanceof FootageStopped) return;
    if (await askForAnotherModel(userId, jobId, input.model, error)) return;
    if (leaveRunningOnSilence(jobId, error)) return;
    if (!(await isStillRunning(userId, jobId))) return;
    const message = footageErrorMessage(error);
    await finishProviderClip(providerJobId, "failed", input.model);
    await saveFailedVideo(userId, jobId, input, message);
    await transitionVideoJob(jobId, "failed", { error: message });
  }
};

const storeClip = async (
  userId: string,
  jobId: string,
  input: JobInput,
  durationSec: number,
  bytes: Uint8Array,
  narration = input.prompt,
) => {
  if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();
  await saveFootage(jobId, bytes);
  const plan = footagePlan(input.prompt, durationSec, input.showText === false ? "" : narration);
  await saveVideoForJob(userId, readyRecord(jobId, input, plan, durationSec, false));
  if (!(await isStillRunning(userId, jobId))) return;
  await markVideoJobProgress(jobId, "finalize", 100);
  await transitionVideoJob(jobId, "succeeded", {
    outputUrl: `/api/videos/${jobId}/file`,
    error: null,
  });
  if (input.appendToProjectId) await appendToProject(userId, input.appendToProjectId, jobId, input, bytes, durationSec);
};

/**
 * Puts a shot made from the editor at the end of its project's main track. The video is already saved,
 * so a failure here only leaves the shot in My videos, to add by hand.
 */
const appendToProject = async (
  userId: string,
  projectId: string,
  jobId: string,
  input: JobInput,
  bytes: Uint8Array,
  durationSec: number,
) => {
  try {
    const seconds = await mediaSeconds(bytes, "mp4").catch(() => durationSec);
    const size = dimensionsFor(input.format);
    await applyProjectEdit(
      userId,
      projectId,
      (timeline) =>
        appendAtMainTrackEnd(timeline, {
          id: crypto.randomUUID(),
          kind: "video",
          source: { type: "video", videoId: jobId },
          name: "Added shot",
          // Whole frames the file holds, so the clip never runs past its last picture.
          durationInFrames: Math.max(1, Math.floor(seconds * FPS)),
          width: size.width,
          height: size.height,
        }).timeline,
      { reason: "Added shot" },
    );
  } catch (error) {
    console.error("Could not add the shot to its project", { jobId, projectId, error });
  }
};

const rememberProviderJob = async (
  jobId: string,
  providerJobId: string,
  provider: VideoProvider,
  sceneIdx = 0,
  model?: string,
) => {
  console.info("Waiting on the video model", { jobId, providerJobId, provider, sceneIdx, model });
  await db.providerJob.deleteMany({ where: { jobId, sceneIdx } });
  await db.providerJob.create({
    data: { providerJobId, provider, jobId, sceneIdx, ...clipStartData(model, new Date()) },
  });
};

/** Keeps the step and percent the model last sent, for the progress bar. */
const rememberClipReport: OnClipReport = async (providerJobId, report) => {
  await db.providerJob.updateMany({ where: { providerJobId, finishedAt: null }, data: { ...report, lastPolledAt: new Date() } });
};

const finishProviderClip = async (providerJobId: string, status: "completed" | "failed", model?: string) => {
  try {
    const existing = await db.providerJob.findUnique({ where: { providerJobId } });
    if (!existing) return;
    const data = clipFinishData(existing, status, model, new Date());
    if (!data) return;
    await db.providerJob.update({ where: { providerJobId }, data });
  } catch (error) {
    console.error("Could not record clip timing", { providerJobId, status, error });
  }
};

const finishSceneClip = async (jobId: string, sceneIdx: number, status: "completed" | "failed", model?: string) => {
  const row = await db.providerJob.findFirst({ where: { jobId, sceneIdx }, orderBy: { createdAt: "desc" } });
  if (!row) return;
  await finishProviderClip(row.providerJobId, status, model);
};

const failOpenClips = async (jobId: string, model?: string) => {
  const open = await db.providerJob.findMany({
    where: { jobId, finishedAt: null, status: { in: ["pending", "in_progress"] } },
  });
  await Promise.all(open.map((row) => finishProviderClip(row.providerJobId, "failed", model)));
};

const resumesAsSegments = (job: { artifacts: unknown; providerJobs: { sceneIdx: number }[] }) =>
  Boolean(readStitchPlan(job.artifacts) || job.providerJobs.some((row) => row.sceneIdx > 0));

const segmentKey = segmentMediaKey;

const stopRequested = async (jobId: string) => {
  try {
    const job = await db.videoJob.findFirst({
      where: { id: jobId },
      select: { stopAfterClip: true, status: true },
    });
    return job?.status === "running" && job.stopAfterClip;
  } catch (error) {
    console.error("Could not read the stop flag. Filming continues.", error);
    return false;
  }
};

/** Stitches the clips filmed so far into a watchable cut and waits. Segment files stay for resume. */
const readStoredClips = async (jobId: string, total: number) => {
  const clips: Uint8Array[] = [];
  for (let index = 0; index < total; index += 1) {
    const saved = await readVideoMedia(segmentKey(jobId, index));
    if (!saved) break;
    clips.push(saved);
  }
  return clips;
};

const publishPartial = async (
  userId: string,
  jobId: string,
  input: JobInput,
  segments: number[],
  beats: string[],
  speech: Uint8Array | null,
) => {
  if (!(await isStillRunning(userId, jobId))) return;
  const stored = await readStoredClips(jobId, segments.length);
  if (stored.length < 1) return;
  const filmed = segments.slice(0, stored.length);
  const duration = filmed.reduce((sum, part) => sum + part, 0);
  let bytes = await stitchClips(stored, segments.slice(0, stored.length));
  if (speech) {
    try {
      bytes = await storeVoiced(jobId, bytes, speech, duration, voicing(input));
    } catch (error) {
      console.error("Could not add narration to the partial video", error);
    }
  }
  await pauseWithCut(userId, jobId, input, bytes, duration, beats.slice(0, stored.length).join("\n\n"), stored.length, segments.length);
};

const pauseWithCut = async (
  userId: string,
  jobId: string,
  input: JobInput,
  bytes: Uint8Array,
  duration: number,
  narration: string,
  filmed: number,
  total: number,
) => {
  if (!(await isStillRunning(userId, jobId))) return;
  await saveFootage(jobId, bytes);
  await saveVideoForJob(
    userId,
    readyRecord(jobId, input, footagePlan(input.prompt, duration, input.showText === false ? "" : narration), duration, false),
  );
  try {
    await transitionVideoJob(jobId, "paused", { outputUrl: `/api/videos/${jobId}/file`, error: null });
  } catch (error) {
    console.error("Could not pause the video", error);
    await db.video.deleteMany({ where: { id: jobId, userId } }).catch(() => undefined);
    return;
  }
  await db.videoJob.update({
    where: { id: jobId },
    data: {
      stopAfterClip: false,
      currentStep: "videos",
      progressPct: progressFor("videos", filmed, Math.max(total, 1)),
    },
  });
};

const SONG_CONCURRENCY = 4;

const rememberSong = async (jobId: string, artifacts: unknown, song: StoredSong) => {
  const current =
    artifacts && typeof artifacts === "object" && !Array.isArray(artifacts) ? (artifacts as Record<string, unknown>) : {};
  await db.videoJob.update({
    where: { id: jobId },
    data: {
      artifacts: JSON.parse(
        JSON.stringify({
          ...current,
          song,
          segments: song.shots.map((shot) => shot.durationSec),
          beats: song.prompts,
          spoken: song.shots.flatMap((shot) => shot.lines).join("\n"),
        }),
      ),
    },
  });
};

const PERFORMER_IMAGE =
  "The reference image is the performer. Keep that exact face, hair, age, and clothes, and do not cast a different person.";
const PERFORMER_SINGS =
  "The reference audio is the song this person is singing. Lip-sync precisely to it from the first frame: every mouth shape matches the sung words, and the mouth closes when the vocal pauses. Keep the face clearly visible.";
const PERFORMER_LISTENS = "This person is not singing in this shot. Mouth closed or relaxed.";
const SCENE_ONLY = "Show the scene, the room, or the instruments. No close-up of a singing mouth.";

const songPrompt = (
  visual: string,
  shot: SongShot,
  preset: Awaited<ReturnType<typeof resolveJobPreset>>,
  direction: string | undefined,
  hasPerformer: boolean,
  scene: string | undefined,
  referenceNote: string,
) => {
  const camera = hasPerformer
    ? `${PERFORMER_IMAGE}\n${shot.kind === "performance" ? PERFORMER_SINGS : PERFORMER_LISTENS}`
    : SCENE_ONLY;
  const place = scene?.trim() ? `Scene: ${scene.trim()}` : "";
  const angle = shot.camera?.trim() ? `Camera: ${shot.camera.trim()}` : "";
  return [camera, place, angle, referenceNote.trim(), withVisualStyle(visual, preset, direction), NO_ON_SCREEN_TEXT]
    .filter((part) => part.trim().length > 0)
    .join("\n");
};

const filmSongShot = async (
  userId: string,
  jobId: string,
  input: JobInput,
  shot: SongShot,
  prompt: string,
  songBytes: Uint8Array,
) => {
  const key = segmentMediaKey(jobId, shot.index);
  if (await readVideoMedia(key)) return;
  const shouldContinue = () => isStillRunning(userId, jobId);
  const save = async (bytes: Uint8Array, model: string) => {
    await finishSceneClip(jobId, shot.index, "completed", model);
    await putVideoMedia(key, bytes, "video/mp4");
  };
  const performerKey = input.referenceKeys?.find((item) => isImageKey(item));
  const planned = songReferences({
    performerKey,
    sceneKeys: input.sceneKeys,
    directionKeys: input.directionKeys,
    lipSync: Boolean(performerKey) && shot.kind === "performance",
  });
  const imageRef = async (imageKey: string) => {
    const hosted = await signedGetUrl(imageKey).catch(() => "");
    const imageUrl = hosted || (await referenceImageDataUrl(userId, [imageKey]));
    if (!imageUrl) return null;
    return { type: "image_url", image_url: { url: imageUrl } };
  };
  const performerImage = performerKey ? await imageRef(performerKey) : null;
  const loadImages = async (keys: readonly string[]) => {
    const images: Record<string, unknown>[] = [];
    for (const imageKey of keys) {
      if (imageKey === performerKey && performerImage) {
        images.push(performerImage);
        continue;
      }
      const image = await imageRef(imageKey);
      if (image) images.push(image);
    }
    return images;
  };
  let audio: Record<string, unknown> | null = null;
  const filmed = shot.filmSec ?? shot.durationSec;
  if (performerImage && shot.kind === "performance") {
    try {
      const slice = await sliceSong(songBytes, shot.startSec, filmed);
      const sliceKey = songSliceKey(jobId, shot.index);
      await putVideoMedia(sliceKey, slice, "audio/wav");
      const audioUrl = await signedVideoMediaUrl(sliceKey);
      if (audioUrl) audio = { type: "audio_url", audio_url: { url: audioUrl } };
    } catch (error) {
      if (error instanceof FootageStopped) throw error;
      console.error("Could not attach the song slice", { jobId, sceneIdx: shot.index, error });
    }
  }
  const film = async (slug: string, references: Record<string, unknown>[]) => {
    const model = generationModelBySlug(slug);
    const clip = await renderFootage(
      {
        prompt,
        format: input.format,
        length: filmed,
        model: slug,
        resolution:
          model && !model.resolutions.includes(input.resolution ?? "") ? clipResolution(model.resolutions) : input.resolution,
        generateAudio: false,
        inputReferences: references,
      },
      shouldContinue,
      (providerJobId, provider) => rememberProviderJob(jobId, providerJobId, provider, shot.index, slug),
    );
    await save(clip.bytes, slug);
  };
  const referencesFor = async (keys: readonly string[], withAudio: boolean) => {
    const images = await loadImages(keys);
    return withAudio && audio ? [...images, audio] : images;
  };
  const performerKeys = performerKey ? [performerKey] : [];
  const tryShot = async (slug: string, withAudio: boolean) => {
    try {
      await film(slug, await referencesFor(planned.keys, withAudio));
      return true;
    } catch (error) {
      if (error instanceof FootageStopped) throw error;
      if (planned.keys.length <= performerKeys.length) throw error;
      console.error("Song clip could not use the extra pictures. Retrying with the performer only.", {
        jobId,
        sceneIdx: shot.index,
        slug,
        error,
      });
      await film(slug, await referencesFor(performerKeys, withAudio));
      return true;
    }
  };
  if (performerKey && audio) {
    for (const slug of singerModels(input.model)) {
      try {
        if (await tryShot(slug, true)) return;
      } catch (error) {
        if (error instanceof FootageStopped) throw error;
        console.error("Singer clip could not use this model", { jobId, sceneIdx: shot.index, slug, error });
      }
    }
  }
  await tryShot(input.model, false);
};

const singerModels = (chosen: string) => singerModelsFor(chosen).map((model) => model.slug);

/** The approved take from the create page, or a new song sung by the character when it has a voice. */
const songForJob = async (userId: string, jobId: string, input: JobInput, hasSinger: boolean) => {
  if (input.songId) {
    const draft = await readSongDraft(userId, input.songId);
    const audio = draft ? await readSongDraftAudio(draft.id) : null;
    if (draft && audio) {
      const lyrics = draft.sections.flatMap((section) => section.lines).join("\n");
      return { sections: draft.sections, words: draft.words, audio, style: draft.style, lyrics };
    }
    console.error("The approved song take is missing. Composing a new one.", { jobId, songId: input.songId });
  }
  const model = generationModelBySlug(input.model);
  if (!model) throw new Error("Pick a video model.");
  const brief = await extractSongBrief(input.prompt);
  const sections = planSongSections(splitLyricSections(brief.lyrics), input.length, lyricsClipDurations(model, hasSinger));
  const composed = await composeSong({
    sections,
    style: brief.style || "pop",
    idempotencyKey: `song:${jobId}`,
  });
  const voice = await resolveCharacterVoice(userId, input.characterId).catch(() => null);
  const audio = voice ? (await singAs(composed.bytes, voice.providerVoiceId)).mix : composed.bytes;
  return { sections, words: composed.words, audio, style: brief.style, lyrics: brief.lyrics };
};

const filmSongVideo = async (userId: string, jobId: string, input: JobInput) => {
  const model = generationModelBySlug(input.model);
  if (!model) throw new Error("Pick a video model.");
  const row = await db.videoJob.findFirst({ where: { id: jobId, userId }, select: { artifacts: true } });
  let song = readStoredSong(row?.artifacts);
  let songBytes = song ? await readVideoMedia(songMediaKey(jobId)) : null;
  if (!song || !songBytes) {
    if (!(await markVideoJobProgress(jobId, "script", 10))) return;
    const hasSinger = (input.referenceKeys?.length ?? 0) > 0;
    const { sections, words, audio, ...brief } = await songForJob(userId, jobId, input, hasSinger);
    const durations = lyricsClipDurations(model, hasSinger);
    const limit = durations.length > 0 ? Math.max(...durations) : input.length;
    const cuts = normalizeCuts(
      input.cuts && input.cuts.length > 0
        ? input.cuts
        : planSegments(input.length, durations).map((seconds) => ({ seconds, camera: "" })),
      input.length,
      limit,
    );
    const shots = planShotsFromCuts(sections, cuts, hasSinger, durations);
    const composed = { bytes: audio, words };
    await putVideoMedia(songMediaKey(jobId), composed.bytes, "audio/mpeg");
    const visuals = await writeBeats({
      prompt: [
        brief.style ? `Music: ${brief.style}` : "",
        input.direction?.trim() ? `Director notes: ${input.direction.trim()}` : "",
        input.scene?.trim() ? `Scene: ${input.scene.trim()}` : "",
        ...shots.map((shot) => {
          const camera = shot.camera?.trim();
          const label = camera ? `${shot.durationSec}s, ${camera}` : `${shot.durationSec}s`;
          return `Shot ${shot.index + 1} (${label}): ${shot.lines.join(" / ") || shot.sectionName}`;
        }),
      ]
        .filter(Boolean)
        .join("\n"),
      segments: shots.map((shot) => shot.durationSec),
      mode: "song",
    });
    const preset = await resolveJobPreset({
      userId,
      prompt: brief.style || brief.lyrics || input.prompt,
      mode: "lyrics",
      engine: "footage",
      presetId: input.presetId,
      visualDirection: input.visualDirection,
    });
    const styled = preset && preset.id !== AUTO_PRESET_ID ? preset : preset;
    const performerKey = input.referenceKeys?.find((item) => isImageKey(item));
    const prompts = shots.map((shot, index) => {
      const references = songReferences({
        performerKey,
        sceneKeys: input.sceneKeys,
        directionKeys: input.directionKeys,
        lipSync: Boolean(performerKey) && shot.kind === "performance",
      });
      return songPrompt(
        visuals[index] || shot.lines.join(". ") || shot.sectionName,
        shot,
        styled,
        input.visualDirection,
        hasSinger,
        input.scene,
        [references.note, input.characterNote].filter(Boolean).join("\n"),
      );
    });
    song = { style: brief.style, sections, shots, words: composed.words, prompts };
    songBytes = composed.bytes;
    await rememberSong(jobId, row?.artifacts, song);
  }
  if (!(await isStillRunning(userId, jobId)) || !song || !songBytes) return;
  const shots = song.shots;
  const prompts = song.prompts.length === shots.length ? song.prompts : shots.map((shot) => shot.sectionName);
  if (!(await markVideoJobProgress(jobId, "videos", progressFor("videos", 0, shots.length)))) return;

  let next = 0;
  let filmed = 0;
  let hold = false;
  let failure: unknown = null;
  const workerCount = Math.min(SONG_CONCURRENCY, Math.max(shots.length, 1));
  const workers = Array.from({ length: workerCount }, async () => {
    while (!failure) {
      if (!(await isStillRunning(userId, jobId))) {
        failure = new FootageStopped();
        return;
      }
      if (!hold && filmed > 0 && (await stopRequested(jobId))) hold = true;
      if (hold || next >= shots.length) return;
      const shot = shots[next];
      next += 1;
      if (!shot) return;
      try {
        await filmSongShot(userId, jobId, input, shot, prompts[shot.index] ?? shot.sectionName, songBytes);
        filmed += 1;
        await markVideoJobProgress(jobId, "videos", progressFor("videos", filmed, shots.length));
      } catch (error) {
        failure = error;
        return;
      }
    }
  });
  await Promise.all(workers);
  if (failure instanceof FootageStopped) throw failure;
  if (failure) throw failure;

  const stored = await readStoredClips(jobId, shots.length);
  if (stored.length < shots.length) {
    if (stored.length < 1 || !songBytes) return;
    const durations = shots.slice(0, stored.length).map((shot) => shot.durationSec);
    const duration = durations.reduce((total, part) => total + part, 0);
    if (!(await markVideoJobProgress(jobId, "render", progressFor("render")))) return;
    const bytes = await assembleSongVideo({
      clips: stored,
      durations,
      song: songBytes,
      words: song.words,
      showText: input.showText !== false,
    });
    const narration = shots
      .slice(0, stored.length)
      .flatMap((shot) => shot.lines)
      .join("\n");
    await pauseWithCut(userId, jobId, input, bytes, duration, narration, stored.length, shots.length);
    return;
  }

  if (!(await markVideoJobProgress(jobId, "render", 80))) return;
  const bytes = await assembleSongVideo({
    clips: stored,
    durations: shots.map((shot) => shot.durationSec),
    song: songBytes,
    words: song.words,
    showText: input.showText !== false,
  });
  const narration = shots.flatMap((shot) => shot.lines).join("\n");
  const duration = shots.reduce((total, shot) => total + shot.durationSec, 0);
  await storeClip(userId, jobId, input, duration, bytes, narration);
  await Promise.all(shots.map((shot) => deleteVideoMedia(segmentMediaKey(jobId, shot.index)).catch(() => undefined)));
};

const filmSegments = async (
  userId: string,
  jobId: string,
  input: JobInput,
  prepared: PreparedJob,
  segments: number[],
  speech: Uint8Array | null,
  /** Seconds each clip is on screen, when that's shorter than it's filmed: a skit's shots follow its voice. */
  showFor?: number[],
) => {
  const beats = prepared.beats.length === segments.length ? prepared.beats : segments.map(() => prepared.prompt);
  // A shot whose model says the line itself is kept on screen until the line is done, so this can grow.
  const shown = [...(showFor?.length === segments.length ? showFor : segments)];
  // Where each line sits in the character's own reading, which a shot's length no longer follows.
  const read = [...shown];
  await db.videoJob.update({
    where: { id: jobId },
    data: {
      artifacts: {
        segments,
        beats,
        spoken: prepared.spoken ?? "",
        spokenBeats: prepared.spokenBeats ?? [],
        // A skit's drawn character, so a retried shot is filmed from the same picture.
        ...(prepared.stillKey && input.mode === "skit" ? { stillKey: prepared.stillKey } : {}),
        // And its voice's timing, so the shots still follow the same take.
        ...(showFor?.length === segments.length ? { voiceSpans: showFor } : {}),
        brief: input.brief
          ? {
              subject: input.brief.subject,
              setting: input.brief.setting,
              director: input.brief.director,
              style: input.brief.style,
              mustKeep: input.brief.mustKeep,
              mustAvoid: input.brief.mustAvoid,
            }
          : null,
        attachmentRoles: (input.attachmentRoles ?? []).map((role) => ({ index: role.index, role: role.role })),
        cuts: (input.cuts ?? []).map((cut) => ({
          seconds: cut.seconds,
          camera: cut.camera,
          ...(cut.action ? { action: cut.action } : {}),
          ...(typeof cut.samePlace === "boolean" ? { samePlace: cut.samePlace } : {}),
          ...(cut.images ? { images: cut.images } : {}),
        })),
      },
    },
  });
  if (!(await markVideoJobProgress(jobId, "videos", progressFor("videos", 0, segments.length)))) {
    throw new FootageStopped();
  }

  const clipBytes: Uint8Array[] = [];
  const smooth = usesSmoothTransitions(input.mode, input.smoothTransitions);
  let lastFrame: string | undefined;
  for (let index = 0; index < segments.length; index += 1) {
    if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();
    const clip = await filmOneSegment({
      userId,
      jobId,
      input,
      prepared,
      index,
      duration: segments[index]!,
      // A clip that runs on from the last one is told so, and starts on that clip's last frame.
      prompt: (() => {
        // A model that says the line itself takes the whole clip, at its own pace: the shot is cut once the
        // line is done. Any other shot is told how much of it is used.
        const shot =
          showFor && speaksInClip(skitSpeechOf(input))
            ? `${beats[index] ?? prepared.prompt}\nTIMING: the character starts saying the line within the first half second, on camera, at a natural, unhurried pace. There is time for all of it and the action.`
            : shownFor(beats[index] ?? prepared.prompt, showFor ? shown[index] : undefined, segments[index]!);
        return index > 0 && lastFrame ? continuationPrompt(shot) : shot;
      })(),
      startFrame: index === 0 ? prepared.imageDataUrl : lastFrame,
      ...(speech && skitSpeechOf(input) === "reference"
        ? { lineAudio: await lineAudioReference(jobId, index, speech, shotStarts(read)[index] ?? 0, segments[index]!) }
        : {}),
    });
    // A skit keeps a clip's sound where the model spoke the line inside it, to re-voice it.
    clipBytes.push(keepsClipSound(input) ? clip.bytes : await muteClip(clip.bytes));
    // The model speaks at its own pace, so the shot is cut where its line ends, not where the reading did.
    if (showFor && speaksInClip(skitSpeechOf(input))) {
      shown[index] = await shownToFinishLine(clip.bytes, shown[index]!, segments[index]!, await lastWordEndsAt(jobId, index, clip.bytes));
    }
    // With smooth transitions off, each clip is its own shot and starts fresh, so it can cut to a new
    // scene.
    // A clip cut short is picked up from the frame it's cut on.
    if (index < segments.length - 1 && smooth) lastFrame = await lastFrameDataUrl(clip.bytes, showFor ? shown[index] : undefined);
    // Seedance takes a face only from a Seedream still, so the frame the next shot starts on is
    // redrawn by Seedream first. It still starts where this shot ended.
    if (lastFrame && index < segments.length - 1 && smooth && isSeedanceModel(input.model)) {
      lastFrame = await seedanceFrameDataUrl(userId, lastFrame, input.format);
    }
    if (!(await markVideoJobProgress(jobId, "videos", progressFor("videos", index + 1, segments.length)))) {
      throw new FootageStopped();
    }
    if (!clip.cached && shouldHoldAfterClip(index, segments.length, await stopRequested(jobId))) {
      await publishPartial(userId, jobId, input, shown, beats, speech);
      return;
    }
  }

  const stitched = await stitchClips(clipBytes, shown);
  const duration = shown.reduce((sum, part) => sum + part, 0);
  const skit = input.mode === "skit" && speech ? await skitFootage(userId, jobId, input, stitched, speech, shown) : null;
  const voiced = skit
    ? await atSocialLoudness(jobId, skit.voice ? await storeVoiced(jobId, skit.video, skit.voice, duration, voicing(input)) : skit.video)
    : speech
      ? await storeVoiced(jobId, stitched, speech, duration, voicing(input))
      : stitched;
  await storeClip(userId, jobId, input, duration, voiced, prepared.spoken?.trim() || beats.join("\n\n"));
  await Promise.all(
    segments
      .flatMap((_, index) => [segmentKey(jobId, index), `${jobId}.skit-line-${index}.wav`])
      .map((key) => deleteVideoMedia(key).catch(() => undefined)),
  );
};

const filmOneSegment = async (input: {
  userId: string;
  jobId: string;
  input: JobInput;
  prepared: PreparedJob;
  index: number;
  duration: number;
  prompt: string;
  startFrame?: string;
  /** The shot's line as audio, for a model that lip-syncs to it. */
  lineAudio?: Record<string, unknown>[];
}) => {
  const key = segmentKey(input.jobId, input.index);
  const stored = await readVideoMedia(key);
  if (stored) return { bytes: stored, cached: true };

  const allowed = generationModelBySlug(input.input.model)?.durations ?? [];
  const request: FootageRequest = {
    prompt: input.prompt,
    format: input.input.format,
    length: filmSecondsFor(input.duration, allowed),
    model: input.input.model,
    resolution: input.prepared.resolution ?? input.input.resolution,
    imageDataUrl: input.startFrame,
    inputReferences: input.lineAudio?.length
      ? [...(referencesForShot(input.prepared, input.index) ?? []), ...input.lineAudio]
      : referencesForShot(input.prepared, input.index),
    // A skit's model makes sound only when it says the line aloud.
    ...(input.input.mode === "skit" ? { generateAudio: speaksInClip(skitSpeechOf(input.input)) } : {}),
  };
  const shouldContinue = () => isStillRunning(input.userId, input.jobId);
  const open = await db.providerJob.findFirst({
    where: { jobId: input.jobId, sceneIdx: input.index, status: { in: ["pending", "in_progress"] } },
  });
  const clip = await filmClipWithRetries(input.jobId, input.index, request, shouldContinue, open);
  await putVideoMedia(key, clip.bytes, "video/mp4");
  return { bytes: clip.bytes, cached: false };
};

/** Planned shots carry their own pictures. Older jobs only send references with the first clip. */
const referencesForShot = (prepared: PreparedJob, index: number) => {
  if (prepared.shotReferences) {
    const shot = prepared.shotReferences[index];
    return shot && shot.length > 0 ? shot : undefined;
  }
  return index === 0 ? prepared.inputReferences : undefined;
};

const stopsTheWait = (error: unknown) =>
  error instanceof FootageStopped ||
  (error instanceof TypeError && (error.message === "fetch failed" || error.message === "terminated"));

/** Tries the same model three times. The third failure asks for a different model. */
const filmClipWithRetries = async (
  jobId: string,
  sceneIdx: number,
  request: FootageRequest,
  shouldContinue: () => Promise<boolean>,
  open: { providerJobId: string; provider: string } | null,
) => {
  let resume = open;
  let last: unknown;
  for (let attempt = 1; attempt <= CLIP_ATTEMPTS; attempt += 1) {
    try {
      if (resume) {
        const model = generationModelBySlug(request.model);
        const bytes = await finishFootage(
          resume.providerJobId,
          isVideoProvider(resume.provider) ? resume.provider : (model?.provider ?? "openrouter"),
          shouldContinue,
          rememberClipReport,
        );
        await finishProviderClip(resume.providerJobId, "completed", request.model);
        return { durationSec: clipDuration(request.length, model?.durations ?? [request.length]), bytes };
      }
      const clip = await renderFootage(
        request,
        shouldContinue,
        (providerJobId, provider) => rememberProviderJob(jobId, providerJobId, provider, sceneIdx, request.model),
        rememberClipReport,
      );
      await finishSceneClip(jobId, sceneIdx, "completed", request.model);
      return clip;
    } catch (error) {
      const action = clipFailureAction(attempt, stopsTheWait(error));
      if (action === "stop") throw error;
      last = error;
      if (resume) {
        await finishProviderClip(resume.providerJobId, "failed", request.model);
        resume = null;
      } else {
        await finishSceneClip(jobId, sceneIdx, "failed", request.model);
      }
      // Seedance refuses the same face every time, so trying again only waits longer.
      const refusedFace = error instanceof Error && isSeedanceFaceRefusal(error.message);
      if (action === "retry" && !refusedFace) {
        console.error("Clip failed, trying again", { jobId, sceneIdx, attempt, error });
        continue;
      }
      if (refusedFace) console.error("Seedance refused a face", { jobId, sceneIdx, error });
      const shown = footageErrorMessage(error);
      throw new ModelChoiceNeeded(shown, providerMessageOf(error, shown));
    }
  }
  const shown = footageErrorMessage(last);
  throw new ModelChoiceNeeded(shown, providerMessageOf(last, shown));
};

const filmDemo = async (userId: string, jobId: string, input: JobInput) => {
  const record: VideoRecord = {
    ...readyRecord(jobId, input, normalizePlan(DEMO_PLAN, input.length), input.length, true),
    title: DEMO_PLAN.title,
    facts: DEMO_FACTS,
    quotes: DEMO_QUOTES,
  };
  await saveVideoForJob(userId, record);
  if (!(await isStillRunning(userId, jobId))) return;
  await markVideoJobProgress(jobId, "finalize", 100);
  await transitionVideoJob(jobId, "succeeded", { outputUrl: null, error: null });
};

/** A failed edit export stays on its job, where the export dialog shows the error. It is not a video. */
const saveFailedVideo = async (userId: string, jobId: string, input: ReturnType<typeof readJobInput>, message: string) => {
  if (input.mode === "editor-export" || input.mode === EDIT_REVIEW_MODE) return;
  const format = isFormat(input.format) ? input.format : "9:16";
  try {
    await saveVideoForJob(userId, {
      id: jobId,
      prompt: input.prompt,
      format,
      length: input.length > 0 ? input.length : 2,
      status: "failed",
      createdAt: new Date().toISOString(),
      title: input.prompt.slice(0, 80),
      facts: [],
      quotes: [],
      plan: null,
      searchSources: [],
      unverifiedFactIds: [],
      model: input.model || "unknown",
      demo: !hasOpenRouterKey(),
      error: message,
    });
  } catch (error) {
    console.error("Could not save the failed video", error);
  }
};

/** A dropped connection is not a result. The row stays running so the wait can continue. */
const leaveRunningOnSilence = (jobId: string, error: unknown) => {
  if (!(error instanceof TypeError)) return false;
  if (error.message !== "fetch failed" && error.message !== "terminated") return false;
  console.error("The video model has not replied. Leaving the job running.", { jobId, cause: error.cause });
  return true;
};

const footagePlan = (prompt: string, durationSec: number, narration = prompt): ScenePlan => {
  const title = titleFromPrompt(prompt);
  return {
    title,
    scenes: [
      {
        type: "footage",
        headline: title,
        narration: narration.trim(),
        factIds: [],
        quote: null,
        durationSec,
      },
    ],
  };
};

const isFormat = (value: string): value is VideoFormat => (VIDEO_FORMATS as readonly string[]).includes(value);

const readSpoken = (artifacts: unknown) => {
  if (!artifacts || typeof artifacts !== "object" || Array.isArray(artifacts)) return "";
  const spoken = (artifacts as Record<string, unknown>).spoken;
  return typeof spoken === "string" ? spoken.trim() : "";
};

const readSpokenBeats = (artifacts: unknown) => {
  if (!artifacts || typeof artifacts !== "object" || Array.isArray(artifacts)) return [];
  const beats = (artifacts as Record<string, unknown>).spokenBeats;
  if (!Array.isArray(beats)) return [];
  return beats.filter((beat): beat is string => typeof beat === "string" && beat.trim().length > 0);
};

const speechForCuts = async (
  userId: string,
  { characterId, voiceId }: Pick<JobInput, "characterId" | "voiceId">,
  prepared: PreparedJob,
  seconds: number[],
) => {
  const beats = prepared.spokenBeats ?? [];
  const timings = voiceBeatTimings(beats, seconds, prepared.length);
  if (timings.length > 0 && timings.length === seconds.length) {
    return speakFittedBeats(userId, characterId, timings, voiceId);
  }
  const spoken = beats.filter(Boolean).join(" ") || prepared.spoken;
  return narrationAudio(userId, characterId, spoken, voiceId);
};

const rememberSpoken = async (jobId: string, artifacts: unknown, spoken: string, spokenBeats?: string[]) => {
  if (readSpoken(artifacts) === spoken && readSpokenBeats(artifacts).join("\n") === (spokenBeats ?? []).join("\n")) return;
  const current =
    artifacts && typeof artifacts === "object" && !Array.isArray(artifacts)
      ? (artifacts as Record<string, unknown>)
      : {};
  await db.videoJob.update({
    where: { id: jobId },
    data: { artifacts: { ...current, spoken, spokenBeats: spokenBeats ?? [] } },
  });
};

const toJobInput = (input: ReturnType<typeof readJobInput>): JobInput => ({
  prompt: input.prompt,
  format: input.format as VideoFormat,
  length: input.length,
  model: input.model,
  mode: input.mode || undefined,
  media: input.media || undefined,
  verbatim: input.verbatim || undefined,
  op: input.op || undefined,
  opValue: input.opValue || undefined,
  orientation: input.orientation || undefined,
  keepSound: input.keepSound,
  smoothTransitions: input.smoothTransitions,
  skitPlan: input.skitPlan.length > 0 ? input.skitPlan : undefined,
  startFrameKey: input.startFrameKey || undefined,
  characterStillKey: input.characterStillKey || undefined,
  appendToProjectId: input.appendToProjectId || undefined,
  characterVoice: input.characterVoice,
  cast: input.cast,
  mediaRanges: input.mediaRanges.length > 0 ? input.mediaRanges : undefined,
  backgroundId: input.backgroundId || undefined,
  backgroundKey: input.backgroundKey || undefined,
  tier: input.tier || undefined,
  resolution: input.resolution || undefined,
  mediaKey: input.mediaKey || input.imageKey || undefined,
  referenceKeys: input.referenceKeys.length > 0 ? input.referenceKeys : undefined,
  showText: input.showText,
  projectId: input.projectId || undefined,
  presetId: input.presetId || undefined,
  visualDirection: input.visualDirection || undefined,
  direction: input.direction || undefined,
  scene: input.scene || undefined,
  directionKeys: input.directionKeys.length > 0 ? input.directionKeys : undefined,
  sceneKeys: input.sceneKeys.length > 0 ? input.sceneKeys : undefined,
  characterId: input.characterId || undefined,
  voiceId: input.voiceId || undefined,
  characterNote: input.characterNote || undefined,
  characterRefs: input.characterRefs || undefined,
  referenceClipKey: input.referenceClipKey || undefined,
  songId: input.songId || undefined,
  vo: input.vo,
  cuts: input.cuts.length > 0 ? input.cuts : undefined,
  clips: input.clips || undefined,
  brief: input.brief.subject || input.brief.setting || input.brief.director || input.brief.mustKeep || input.brief.style || input.brief.mustAvoid
    ? input.brief
    : undefined,
  attachmentRoles: input.attachmentRoles.length > 0 ? input.attachmentRoles : undefined,
  layout: input.layout ?? undefined,
  captioning: input.captioning ?? undefined,
});
