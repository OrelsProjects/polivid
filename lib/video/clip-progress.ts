import { progressFor } from "./job-status";

/** Where OpenRouter says a clip is. It only moves forward, and any step can be skipped. */
export const CLIP_STAGES = ["submitting", "queued_at_provider", "generating", "finalizing"] as const;
export type ClipStage = (typeof CLIP_STAGES)[number];

export const isClipStage = (value: unknown): value is ClipStage => (CLIP_STAGES as readonly unknown[]).includes(value);

/** What one poll said about an unfinished clip. A field is missing when the provider didn't send it. */
export interface ClipReport {
  stage?: ClipStage;
  /** Whole percent, 1 to 100. */
  progressPct?: number;
}

/**
 * The step and percent in an OpenRouter poll reply. Only some providers send a percent, and a 0 says
 * nothing the step doesn't, so it is left out and the estimate is used until there is a real number.
 */
export const readClipReport = (reply: { status_detail?: unknown; progress?: unknown }): ClipReport => {
  const progress = typeof reply.progress === "number" && Number.isFinite(reply.progress) ? Math.min(100, Math.floor(reply.progress)) : 0;
  return {
    ...(isClipStage(reply.status_detail) ? { stage: reply.status_detail } : {}),
    ...(progress > 0 ? { progressPct: progress } : {}),
  };
};

/** An unfinished clip never counts as more than this much done. */
const MOST_OPEN = 0.97;
const MOST_ESTIMATED = 0.95;

/**
 * How far along a clip probably is, from how long this model usually takes. It follows the clock up
 * to 80% of the usual time, then slows down, so a late clip never looks finished.
 */
export const estimatedFraction = (elapsedSec: number, typicalSec: number) => {
  if (!(typicalSec > 0) || !(elapsedSec > 0)) return 0;
  const ratio = elapsedSec / typicalSec;
  return Math.min(MOST_ESTIMATED, ratio < 0.8 ? ratio : 1 - 0.2 * Math.exp(-(ratio - 0.8) / 0.2));
};

export interface ProgressClip {
  sceneIdx: number;
  status: string;
  startedAt: Date | null;
  progressPct: number | null;
  stage: string | null;
}

export const isOpenClip = (clip: { status: string }) => clip.status === "pending" || clip.status === "in_progress";

/** The model's own percent when it sent one, otherwise the estimate. 0 with neither. */
export const clipFraction = (clip: ProgressClip, typicalSec: number | null, now: number) => {
  if (clip.stage === "finalizing") return MOST_OPEN;
  if (clip.progressPct) return Math.min(MOST_OPEN, clip.progressPct / 100);
  if (!typicalSec || !clip.startedAt) return 0;
  return estimatedFraction((now - clip.startedAt.getTime()) / 1000, typicalSec);
};

/** The job's percent while clips are filming: finished clips, plus how far along the open ones are. */
export const filmingProgress = (
  storedPct: number,
  clips: readonly ProgressClip[],
  clipTotal: number,
  typicalSec: number | null,
  now: number,
) => {
  const done = new Set(clips.filter((clip) => clip.status === "completed").map((clip) => clip.sceneIdx)).size;
  const open = clips.filter(isOpenClip).reduce((sum, clip) => sum + clipFraction(clip, typicalSec, now), 0);
  if (open === 0) return storedPct;
  return Math.max(storedPct, progressFor("videos", done + open, clipTotal));
};
