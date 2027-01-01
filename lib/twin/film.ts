import "server-only";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { getUpload } from "@/lib/storage/s3";
import { uploadExtension } from "@/lib/storage/upload-key";
import { markVideoJobProgress } from "@/lib/video/jobs";
import { putVideoMedia, readVideoMedia, signedVideoMediaUrl } from "@/lib/video/media-store";
import { spokenScript } from "@/lib/video/script-markup";
import { mediaSeconds, talkingHeadAudioKey, talkingHeadSpeech } from "@/lib/video/talking-head";
import type { JobInput } from "@/lib/video/worker-support";
import { renderBaseFootage, type BaseSource } from "./assemble";
import { planBaseFootage, twinOutputSize, type BasePlan, type TwinFormat, type TwinTier } from "./base-plan";
import { clipsForFormat, loadTwinCharacter } from "./character";
import { twinSyncModel } from "./pricing";
import { getLipsync, isSyncFinished, startLipsync, SyncError, syncFailureMessage } from "./sync";

/**
 * Makes a Twin Video:
 * 1. The script in the character's voice (kept, so a resumed job says the same take), and its length.
 * 2. Base footage from the character's verified clips, planned to that length and rendered silent.
 * 3. sync.so lip-syncs the base to the voice. The job id is kept, so a restarted worker picks the same
 *    job back up instead of paying for a second one.
 * The finished file carries the voice as its sound, so nothing is laid over it afterwards.
 */

const POLL_MS = 5_000;
/** sync.so says to retry a busy account after a short wait. */
const BUSY_RETRY_MS = 20_000;

const baseKey = (jobId: string) => `${jobId}.twin-base.mp4`;

interface TwinArtifacts {
  twinSeed?: number;
  twinPlan?: BasePlan;
  twinSyncId?: string;
  /** Counts sync.so jobs that ended in failure, so a retry starts a new one under a new idempotency key. */
  twinSyncTry?: number;
}

const readArtifacts = async (jobId: string) => {
  const job = await db.videoJob.findUnique({ where: { id: jobId }, select: { artifacts: true } });
  const artifacts = job?.artifacts && typeof job.artifacts === "object" && !Array.isArray(job.artifacts) ? (job.artifacts as Record<string, unknown>) : {};
  return artifacts;
};

const remember = async (jobId: string, patch: TwinArtifacts) => {
  const current = await readArtifacts(jobId);
  await db.videoJob.update({ where: { id: jobId }, data: { artifacts: JSON.parse(JSON.stringify({ ...current, ...patch })) } });
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class TwinStopped extends Error {}

/** Plans and renders the base footage, stores it, and returns a link sync.so can fetch. */
const prepareBase = async (userId: string, jobId: string, input: JobInput, seconds: number, seed: number) => {
  if (!input.characterId) throw new Error("This Twin Video has no character.");
  const twin = await loadTwinCharacter(userId, input.characterId);
  if (!twin) throw new Error("The character for this Twin Video was deleted.");
  // Checked again: the owner may have removed clips or a new statement may have failed since it was queued.
  if (!twin.status.ready) throw new Error(twin.status.blocker ?? "This character can't make a Twin Video now.");
  const format = input.format as TwinFormat;
  const tier = (input.tier ?? "pro") as TwinTier;
  const fit = clipsForFormat(twin.usable, format, tier);
  if (fit.problem) throw new Error(fit.problem);
  const plan = planBaseFootage({
    clips: fit.clips.map((clip) => ({ id: clip.id, usableStart: clip.check.usableStart, usableEnd: clip.check.usableEnd, pauses: clip.check.pauses })),
    seconds,
    seed,
  });
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-twin-base-"));
  try {
    const sources = new Map<string, BaseSource>();
    for (const clip of fit.clips) {
      if (!plan.pieces.some((piece) => piece.clipId === clip.id)) continue;
      // A temp folder. Without this comment the build packs the whole repo into every server function.
      const file = path.join(/*turbopackIgnore: true*/ dir, `${clip.id}.${uploadExtension(clip.key) || "mp4"}`);
      await writeFile(file, (await getUpload(clip.key)).bytes);
      sources.set(clip.id, { file, width: clip.check.width, height: clip.check.height, face: clip.check.face });
    }
    const out = path.join(dir, "base.mp4");
    await renderBaseFootage({ pieces: plan.pieces, sources, format, size: twinOutputSize(format, tier), dir, out });
    await putVideoMedia(baseKey(jobId), new Uint8Array(await readFile(out)), "video/mp4");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  await remember(jobId, { twinPlan: plan });
  return plan;
};

const signed = async (key: string) => {
  const url = await signedVideoMediaUrl(key, 6 * 60 * 60);
  if (!url) throw new Error("Twin Video needs file storage (S3), so the lip-sync service can read the footage.");
  return url;
};

/**
 * Runs a Twin Video job to a finished file. `stillRunning` is checked between steps and on every poll;
 * it also keeps the job's heartbeat fresh, so no other process takes it over mid-poll.
 */
export const makeTwinVideo = async (userId: string, jobId: string, input: JobInput, stillRunning: () => Promise<boolean>) => {
  const artifacts = await readArtifacts(jobId);
  const script = spokenScript(input.prompt.trim()) || input.prompt.trim();
  if (!script) throw new Error("Write the words to say.");

  if (!(await markVideoJobProgress(jobId, "script", 10))) throw new TwinStopped();
  const speech =
    (await readVideoMedia(talkingHeadAudioKey(jobId))) ?? (await talkingHeadSpeech(userId, input.characterId, script, input.voiceId));
  await putVideoMedia(talkingHeadAudioKey(jobId), speech, "audio/mpeg");
  const seconds = await mediaSeconds(speech, "mp3");

  let syncId = typeof artifacts.twinSyncId === "string" ? artifacts.twinSyncId : undefined;
  const syncTry = typeof artifacts.twinSyncTry === "number" ? artifacts.twinSyncTry : 0;
  if (!syncId) {
    if (!(await markVideoJobProgress(jobId, "images", 30))) throw new TwinStopped();
    const seed = typeof artifacts.twinSeed === "number" ? artifacts.twinSeed : Math.floor(Math.random() * 2 ** 31);
    if (typeof artifacts.twinSeed !== "number") await remember(jobId, { twinSeed: seed });
    // A base already rendered on an earlier run of this job is used as it is.
    if (!(await readVideoMedia(baseKey(jobId)))) await prepareBase(userId, jobId, input, seconds, seed);
    if (!(await stillRunning())) throw new TwinStopped();
    if (!(await markVideoJobProgress(jobId, "videos", 45))) throw new TwinStopped();
    for (;;) {
      try {
        syncId = await startLipsync({
          model: twinSyncModel(input.model),
          videoUrl: await signed(baseKey(jobId)),
          audioUrl: await signed(talkingHeadAudioKey(jobId)),
          // One sync.so job per video attempt, even if this step runs twice.
          idempotencyKey: `twin-${jobId}-${syncTry}`,
        });
        break;
      } catch (error) {
        if (!(error instanceof SyncError) || !error.retryable) throw error;
        await sleep(BUSY_RETRY_MS);
        if (!(await stillRunning())) throw new TwinStopped();
      }
    }
    await remember(jobId, { twinSyncId: syncId });
  }

  let progress = 50;
  for (;;) {
    if (!(await stillRunning())) throw new TwinStopped();
    const generation = await getLipsync(syncId);
    if (isSyncFinished(generation.status)) {
      if (generation.status !== "COMPLETED" || !generation.outputUrl) {
        // Forget the failed job, so retrying the video starts a fresh one instead of reading this failure again.
        await remember(jobId, { twinSyncId: undefined, twinSyncTry: syncTry + 1 });
        throw new Error(syncFailureMessage(generation));
      }
      const response = await fetch(generation.outputUrl);
      if (!response.ok) throw new Error(`Could not download the finished Twin Video (${response.status}).`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const durationSec = await mediaSeconds(bytes, "mp4").catch(() => generation.outputDuration ?? seconds);
      return { bytes, durationSec, script };
    }
    progress = Math.min(88, progress + 2);
    await markVideoJobProgress(jobId, "videos", progress);
    await sleep(POLL_MS);
  }
};
