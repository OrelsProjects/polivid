import "server-only";
import { hasOpenRouterKey } from "@/lib/ai/openrouter";
import { videoJobCredits } from "@/lib/billing/estimate";
import { queueVideoFromInput } from "@/lib/video/create-request";
import { clipDuration, generationModelById, generationModelBySlug, type GenerationModel } from "@/lib/video/models";
import { isVideoTier, resolveModeTier } from "@/lib/video/modes";
import { planShotsFromInput } from "@/lib/video/plan-shots";
import { MAX_VIDEO_LENGTH, MIN_VIDEO_LENGTH, VIDEO_FORMATS, type VideoFormat } from "@/lib/video/schema";
import { skitBeats, skitLookOf, skitMayDrawCharacter, skitPlanCuts } from "@/lib/video/skit";
import { OFF_VOICE_ID, STUDIO_VOICE_ID } from "@/lib/voice/constants";
import { getProjectForUser } from "./projects";
import { saveLastShownFrame, shotDefaultsFor, type ShotDefaults } from "./shot-start";

export class AddShotError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AddShotError";
  }
}

/** One planned shot of a skit continuation, as the writer approves it. */
export interface AddedShotPlan {
  shot: string;
  seconds: number;
  sound: string;
  soundAt?: number;
  hold: number;
}

/** How a new shot is filmed: a character acting and saying lines, or the last frame set in motion. */
export type AddShotKind = "skit" | "motion";

/** Seconds a shot with no lines runs. */
const MOTION_SECONDS = 5;

const projectFor = async (userId: string, projectId: string) => {
  const project = await getProjectForUser(userId, projectId);
  if (!project) throw new AddShotError("Not found.", 404);
  return project;
};

const formatOf = (defaults: ShotDefaults | null, fallback: VideoFormat): VideoFormat =>
  (VIDEO_FORMATS as readonly string[]).includes(defaults?.format ?? "") ? (defaults!.format as VideoFormat) : fallback;

const tierOf = (defaults: ShotDefaults | null) => (defaults && isVideoTier(defaults.tier) ? defaults.tier : "pro");

/** The model to film with: the one picked, else the one the video was made with, else the mode's own. */
const modelFor = (kind: AddShotKind, defaults: ShotDefaults | null, modelId?: string): GenerationModel | null => {
  if (modelId) return generationModelById(modelId) ?? null;
  const own = defaults?.model ? generationModelBySlug(defaults.model) : null;
  if (own && (kind === "skit" ? defaults?.mode === "skit" : true)) return own;
  return resolveModeTier(kind === "skit" ? "skit" : "image", tierOf(defaults))?.model ?? null;
};

const hasCharacter = (defaults: ShotDefaults | null) =>
  Boolean(defaults?.characterId && defaults.characterId !== OFF_VOICE_ID && defaults.characterId !== STUDIO_VOICE_ID);

/**
 * Which way a new shot is filmed. Words outside brackets are lines the video's character says, so a
 * video with a character and lines continues as a skit. Anything else sets the last frame in motion
 * as described: a video with no character has no one to say lines, so all its text is the motion.
 */
const kindFor = (script: string, defaults: ShotDefaults | null): AddShotKind =>
  hasCharacter(defaults) && skitBeats(script, []).some((beat) => beat.say.trim()) ? "skit" : "motion";

/** A motion shot's prompt: what was written, without the brackets. */
const motionPrompt = (script: string) => script.replace(/[[\]]/g, " ").replace(/\s+/g, " ").trim();

/** The skit look a continuation keeps: the video's own, or the character as they are. */
const skitLookFor = (defaults: ShotDefaults) => (defaults.mode === "skit" ? defaults.presetId || "auto" : "own");

/** Everything a new shot is decided from: the project, what it continues, and how it's filmed. */
const resolveShot = async (userId: string, projectId: string, input: { script: string; modelId?: string }) => {
  const project = await projectFor(userId, projectId);
  const defaults = await shotDefaultsFor(userId, project);
  const script = input.script.trim();
  if (script.length < 3) throw new AddShotError("Write what happens next.", 400);
  const kind = kindFor(script, defaults);
  const model = modelFor(kind, defaults, input.modelId);
  if (!model) throw new AddShotError("Pick a video model.", 400);
  return { project, defaults, script, kind, model, format: formatOf(defaults, project.format), tier: tierOf(defaults) };
};

const motionCredits = (tier: string, model: GenerationModel) =>
  videoJobCredits({ demo: !hasOpenRouterKey(), mode: "image", tier, modelId: model.id, length: clipDuration(MOTION_SECONDS, model.durations) });

/** Plans the shots to add and prices them. Nothing is filmed or charged. */
export const planAddedShots = async (userId: string, projectId: string, input: { script: string; modelId?: string }) => {
  const { defaults, script, kind, model, format, tier } = await resolveShot(userId, projectId, input);
  if (kind === "motion") {
    const seconds = clipDuration(MOTION_SECONDS, model.durations);
    return {
      kind,
      modelId: model.id,
      format,
      seconds,
      shots: [{ shot: motionPrompt(script), seconds, sound: "", hold: 0, say: "" }],
      credits: motionCredits(tier, model),
    };
  }
  const plan = (await planShotsFromInput({
    mode: "skit",
    prompt: script,
    tier,
    model: model.id,
    format,
    presetId: skitLookFor(defaults!),
    continues: { after: defaults!.lastShotEnd || undefined },
    stillReady: Boolean(defaults!.stillKey),
  })) as { shots: (AddedShotPlan & { say: string })[]; seconds: number; credits: number };
  return { kind, modelId: model.id, format, seconds: plan.seconds, shots: plan.shots, credits: plan.credits };
};

/** What filming these planned shots holds, priced from the plan alone. Nothing is planned again. */
export const addedShotsCredits = async (
  userId: string,
  projectId: string,
  input: { script: string; modelId?: string; plan?: AddedShotPlan[] },
) => {
  const { defaults, kind, model, tier } = await resolveShot(userId, projectId, input);
  if (kind === "motion") return motionCredits(tier, model);
  if (!input.plan?.length) throw new AddShotError("Plan the shots first.", 400);
  const cuts = skitPlanCuts(input.plan);
  return videoJobCredits({
    demo: !hasOpenRouterKey(),
    mode: "skit",
    tier,
    modelId: model.id,
    length: cuts.reduce((sum, cut) => sum + cut.seconds, 0),
    cuts,
    drawsCharacter: !defaults!.stillKey && skitMayDrawCharacter(skitLookOf(skitLookFor(defaults!))),
  });
};

/**
 * Films the shots and adds them to the end of the project's main track when they're done. The first
 * shot starts on the frame the timeline ends on.
 */
export const filmAddedShots = async (
  userId: string,
  projectId: string,
  input: { script: string; modelId?: string; plan?: AddedShotPlan[] },
) => {
  const { project, defaults, script, kind, model, format, tier } = await resolveShot(userId, projectId, input);
  if (kind === "skit" && !input.plan?.length) throw new AddShotError("Plan the shots first.", 400);
  const startFrameKey = await saveLastShownFrame(userId, project.timeline).catch((error) => {
    console.error("Could not take the timeline's last frame", { projectId, error });
    return null;
  });
  if (kind === "motion") {
    if (!startFrameKey) throw new AddShotError("End the main track on a filmed clip first: a shot with no lines sets its last frame in motion.", 400);
    return queueVideoFromInput(userId, {
      mode: "image",
      tier,
      model: model.id,
      format,
      length: clipDuration(MOTION_SECONDS, model.durations),
      prompt: motionPrompt(script),
      imageKey: startFrameKey,
      appendToProjectId: projectId,
    });
  }
  const plan = input.plan!;
  const seconds = plan.reduce((sum, shot) => sum + shot.seconds, 0);
  return queueVideoFromInput(userId, {
    mode: "skit",
    tier,
    model: model.id,
    format,
    length: Math.min(MAX_VIDEO_LENGTH, Math.max(MIN_VIDEO_LENGTH, Math.round(seconds))),
    prompt: script,
    presetId: skitLookFor(defaults!),
    characterId: defaults!.characterId,
    ...(defaults!.characterLookId ? { characterLookId: defaults!.characterLookId } : {}),
    ...(defaults!.voiceId ? { voiceId: defaults!.voiceId } : {}),
    ...(typeof defaults!.smoothTransitions === "boolean" ? { smoothTransitions: defaults!.smoothTransitions } : {}),
    skitPlan: plan,
    ...(startFrameKey ? { startFrameKey } : {}),
    ...(defaults!.stillKey ? { characterStillKey: defaults!.stillKey } : {}),
    appendToProjectId: projectId,
  });
};
