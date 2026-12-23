import { isVoicedGraphicsJob } from "./graphics/options";
import type { JobStep } from "./job-status";
import { JOB_STEPS } from "./job-status";
import { EDIT_MODEL } from "./edit-ops";
import { generationModelBySlug } from "./models";
import { isStitchedMode, planSegments } from "./segments";
import { LOOP_MODEL, STILLS_MODEL } from "./stills";
import { isSwapOrientation, swapMethodForModel, swapPartCount } from "./swap";

export const STEP_LABEL: Record<JobStep, string> = {
  script: "Writing the script",
  images: "Making the frames",
  videos: "Generating with the model",
  render: "Rendering the video",
  finalize: "Saving the video",
};

export type StageState = "done" | "current" | "upcoming";

const EDITOR_MODEL = "editor";

/** Stages this job is expected to pass through, in order. */
export const stagesForJob = (job: {
  mode: string;
  tier: string;
  model: string;
  length: number;
  orientation?: string;
  /** Whose voice a swap gets after the picture is made, which is a render step. */
  voiceName?: string | null;
}): JobStep[] => {
  if (job.model === EDITOR_MODEL || job.model === EDIT_MODEL) return ["render", "finalize"];
  if (job.model === STILLS_MODEL) return ["script", "images", "render", "finalize"];
  if (job.model === LOOP_MODEL || job.mode === "captions") return ["script", "render", "finalize"];
  // Joining a long swap's parts and adding the character's voice both happen in the render step.
  if (job.mode === "swap") return clipCountForJob(job) > 1 || job.voiceName ? ["videos", "render", "finalize"] : ["videos", "finalize"];
  if (isVoicedGraphicsJob(job)) return ["script", "render", "finalize"];
  if (job.mode === "motion-graphics") {
    return job.tier === "ultra" ? ["script", "images", "finalize"] : ["script", "finalize"];
  }
  const steps: JobStep[] = ["script", "videos"];
  if (clipCountForJob(job) > 1) steps.push("render");
  steps.push("finalize");
  return steps;
};

/** How many clips a stitched footage job will film. Planned shots film one clip per stored cut. */
export const clipCountForJob = (job: {
  mode: string;
  model: string;
  length: number;
  cuts?: readonly { seconds: number }[];
  clips?: number;
  orientation?: string;
}) => {
  if (job.mode === "swap") {
    return swapPartCount(job.length, swapMethodForModel(job.model), isSwapOrientation(job.orientation) ? job.orientation : undefined);
  }
  if ((job.mode === "lyrics" || job.mode === "prompt" || job.mode === "skit") && job.cuts && job.cuts.length > 0) return job.cuts.length;
  const model = generationModelBySlug(job.model);
  if (!model || !isStitchedMode(job.mode)) return 1;
  return Math.max(planSegments(job.length, model.durations, job.clips || undefined).length, 1);
};

/**
 * 1-based clip being filmed. An open provider clip wins. Otherwise it is the
 * next clip after the ones already stored. One-clip jobs return null.
 */
export const filmingClipIndex = (
  clips: readonly { sceneIdx: number; status: string }[],
  total: number,
): number | null => {
  if (total <= 1) return null;
  const open = clips.filter((clip) => clip.status === "pending" || clip.status === "in_progress");
  if (open.length > 0) return Math.min(total, Math.max(...open.map((clip) => clip.sceneIdx)) + 1);
  const done = new Set(clips.filter((clip) => clip.status === "completed").map((clip) => clip.sceneIdx)).size;
  return Math.min(total, done + 1);
};

/** True when this finished clip should be the last one before a pause. The final clip always completes the video. */
export const shouldHoldAfterClip = (index: number, total: number, stopAfterClip: boolean) =>
  stopAfterClip && index < total - 1;

export const completedClipCount = (clips: readonly { sceneIdx: number; status: string }[]) =>
  new Set(clips.filter((clip) => clip.status === "completed").map((clip) => clip.sceneIdx)).size;

export const clipProgressLabel = (
  index: number | null,
  total: number,
  parallel?: { done?: number },
) => {
  if (total <= 1) return "";
  if (parallel) {
    if (parallel.done === undefined) return `${total} clips`;
    return `${parallel.done} of ${total} clips filmed`;
  }
  if (index) return `Clip ${index} of ${total}`;
  return `${total} clips`;
};

export const stepLabel = (step: JobStep, mode?: string, swap?: { voiceName?: string | null; parts?: number }) => {
  if (step === "script" && mode === "lyrics") return "Writing the song";
  if (step === "render" && mode === "swap") {
    const joining = (swap?.parts ?? 1) > 1;
    if (swap?.voiceName) return joining ? `Joining the parts and giving ${swap.voiceName} their voice` : `Giving ${swap.voiceName} their voice`;
    if (joining) return "Joining the parts";
  }
  return STEP_LABEL[step];
};

/** Expected stages, plus the live step when the job is on one that path usually skips. */
export const visibleStages = (expected: readonly JobStep[], current: JobStep | null): JobStep[] => {
  if (!current || expected.includes(current)) return [...expected];
  const stages = [...expected];
  const at = stages.findIndex((step) => JOB_STEPS.indexOf(step) > JOB_STEPS.indexOf(current));
  stages.splice(at === -1 ? stages.length : at, 0, current);
  return stages;
};

export const stageState = (step: JobStep, stages: readonly JobStep[], current: JobStep | null): StageState => {
  if (step === current) return "current";
  if (!current) return "upcoming";
  const stepIndex = stages.indexOf(step);
  const currentIndex = stages.indexOf(current);
  if (stepIndex === -1 || currentIndex === -1) return "upcoming";
  return stepIndex < currentIndex ? "done" : "upcoming";
};
