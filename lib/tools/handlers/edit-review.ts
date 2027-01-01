import "server-only";
import { db } from "@/lib/db";
import { getProjectForUser } from "@/lib/editor/projects";
import { EDIT_REVIEW_MODE, type ReviewRequest, type ReviewResult } from "@/lib/editor/review";
import { readReviewRequest, readReviewResult } from "@/lib/editor/review-store";
import { timelineDurationInFrames } from "@/lib/editor/schema";
import { kickVideoJob } from "@/lib/jobs/dispatch";
import { isSongId, readSongDraft } from "@/lib/music/song-draft";
import { isAudioKey, isOwnedUploadKey, isVideoKey } from "@/lib/storage/upload-key";
import type { ToolContext, ToolHandler } from "@/lib/tools/types";
import { hasFootage } from "@/lib/video/footage";
import { createQueuedVideoJob, EDITOR_EXPORT_MODEL } from "@/lib/video/jobs";
import { isVideoId } from "@/lib/video/media-store";
import { FPS } from "@/lib/video/schema";
import { getVideoForUser } from "@/lib/videos";
import { asRecord, text } from "./support";

const OPEN = { in: ["queued", "running"] };
/** More than this at once only makes each of them wait longer. */
const MOST_OPEN = 4;

const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
const inFrames = (value: unknown) => {
  const seconds = number(value);
  return seconds === undefined ? undefined : Math.round(seconds * FPS);
};

const reviewJobs = (userId: string, where: { id?: string; status?: typeof OPEN } = {}) =>
  db.videoJob.findMany({
    where: { userId, ...where, input: { path: ["mode"], equals: EDIT_REVIEW_MODE } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, status: true, error: true, input: true },
  });

const startReview = async (ctx: ToolContext, title: string, review: ReviewRequest) => {
  const open = await reviewJobs(ctx.userId, { status: OPEN });
  // Keys can come back from the database in another order.
  const same = (a: unknown, b: unknown) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort());
  const waiting = review.of === "media" ? open.find((job) => job.status === "queued" && same(readReviewRequest(job.input), review)) : undefined;
  if (!waiting && open.length >= MOST_OPEN) return { error: `${open.length} reviews are already running. Read those with get_edit_review first.` };
  const id =
    waiting?.id ??
    (await createQueuedVideoJob(ctx.userId, { prompt: title, format: "9:16", length: 2, model: EDITOR_EXPORT_MODEL, mode: EDIT_REVIEW_MODE, review })).id;
  if (!waiting) kickVideoJob(ctx.userId, id, "Edit review stopped");
  return { reviewId: id, status: "queued", next: `Call get_edit_review with reviewId "${id}". It takes a minute or two, and waits its turn behind videos that are rendering.` };
};

export const editReviewHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const projectId = text(row.projectId) || ctx.projectId || "";
  if (!projectId) return { error: "Pass projectId from open_in_editor." };
  const project = await getProjectForUser(ctx.userId, projectId);
  if (!project) return { error: "That project was not found." };
  const from = inFrames(row.startSec);
  const to = inFrames(row.endSec);
  const total = timelineDurationInFrames(project.timeline);
  if (!project.timeline.tracks.some((track) => track.items.length > 0)) return { error: "This timeline is empty." };
  if (from !== undefined && from >= total) return { error: `The edit is ${(total / FPS).toFixed(2)} s long. Pass a smaller startSec.` };
  if (from !== undefined && to !== undefined && to <= from) return { error: "endSec has to come after startSec." };
  const frames = number(row.frames);
  return startReview(ctx, `Review of ${project.title}`, {
    of: "edit",
    projectId,
    ...(from !== undefined ? { from } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(frames ? { frames } : {}),
  });
};

type MediaRequest = Extract<ReviewRequest, { of: "media" }>;

const mediaToStudy = async (ctx: ToolContext, row: Record<string, unknown>): Promise<MediaRequest["asset"] | { error: string }> => {
  const videoId = text(row.videoId);
  const key = text(row.mediaKey);
  const songId = text(row.songId);
  if ([videoId, key, songId].filter(Boolean).length !== 1) return { error: "Pass one of videoId, mediaKey, or songId." };
  if (videoId) {
    const video = isVideoId(videoId) ? await getVideoForUser(ctx.userId, videoId) : null;
    if (!video || !(await hasFootage(video.id))) return { error: "That video was not found, or it isn't ready." };
    return { kind: "video", source: { type: "video", videoId: video.id }, name: video.title || "Video" };
  }
  if (songId) {
    const song = isSongId(songId) ? await readSongDraft(ctx.userId, songId) : null;
    return song ? { kind: "audio", source: { type: "song", songId: song.id }, name: "Song" } : { error: "That song was not found." };
  }
  if (!isOwnedUploadKey(ctx.userId, key)) return { error: "That file is not in your uploads." };
  const kind = isVideoKey(key) ? "video" : isAudioKey(key) ? "audio" : null;
  return kind ? { kind, source: { type: "upload", key }, name: "Upload" } : { error: "Only video and audio files can be studied." };
};

export const analyzeMediaHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const asset = await mediaToStudy(ctx, row);
  if ("error" in asset) return asset;
  const frames = number(row.frames);
  return startReview(ctx, `Look at ${asset.name}`, { of: "media", asset, ...(frames ? { frames } : {}) });
};

/** How long one call waits for a review, so that an agent doesn't have to keep asking. */
const WAIT_MS = 40_000;
const ASK_EVERY_MS = 2_000;

/** What the numbers mean, in words, where they point at a problem. */
const remarks = (result: ReviewResult): string[] => {
  const { sound } = result;
  const said: string[] = [];
  if (!sound || sound.lufs === null) said.push(result.of === "edit" ? "There is no sound." : "No sound was found.");
  else {
    if (result.exportLoudness) said.push(`This is the mix before finishing: the export is brought to ${result.exportLoudness} LUFS.`);
    else if (result.of === "edit" && sound.lufs < -18) said.push(`Quiet for social video (${sound.lufs} LUFS). edit_set_finish with loudness -14 brings the export up.`);
    if (sound.truePeakDb !== null && sound.truePeakDb > -1) said.push(`The peaks reach ${sound.truePeakDb} dB, so it may distort. Lower the loudest clip.`);
  }
  if (result.beats) {
    said.push(
      result.beats.confidence >= 0.25
        ? `The beat is about ${result.beats.bpm} BPM, with a beat at ${result.beats.firstBeatSec} s of the file. Give both to edit_set_markers, adding where the song starts on the timeline.`
        : "No steady beat was found, so cut this by ear: use the loudness over time.",
    );
  }
  return said;
};

export const getEditReviewHandler: ToolHandler = async (input, ctx) => {
  const id = text(asRecord(input).reviewId);
  if (!isVideoId(id)) return { error: "That review was not found." };
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const [job] = await reviewJobs(ctx.userId, { id });
    if (!job) return { error: "That review was not found. Only the last few are kept." };
    if (job.status === "failed" || job.status === "canceled") return { error: job.error || "The review didn't finish. Start another one." };
    if (job.status === "succeeded") {
      const result = await readReviewResult(id);
      if (!result) return { error: "That review's files are gone. Start another one." };
      return {
        reviewId: id,
        status: "ready",
        ...result,
        remarks: remarks(result),
        reading:
          result.of === "edit"
            ? "The sheet reads left to right, top to bottom, with each frame's time on it. \"12.30s 4|\" is the last frame of shot 4 and \"|5\" the first of shot 5, so those pairs show each cut. In the waveform, yellow lines are cuts and white ticks are seconds (every 5 or 10 in longer pieces)."
            : "The sheet reads left to right, top to bottom, with each frame's time in the file. In the waveform, yellow lines are changes of shot and white ticks are seconds (every 5 or 10 in longer files).",
      };
    }
    if (Date.now() > until) return { reviewId: id, status: job.status, next: "Not ready yet. Call get_edit_review again." };
    await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS));
  }
};
