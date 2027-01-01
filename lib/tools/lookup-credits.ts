import "server-only";
import { hasOpenRouterKey } from "@/lib/ai/openrouter";
import { videoJobCredits } from "@/lib/billing/estimate";
import { estimateProductionCredits } from "@/lib/billing/production";
import { db } from "@/lib/db";
import { addedShotsCredits, type AddedShotPlan } from "@/lib/editor/add-shot";
import { refilmCredits } from "@/lib/production/refilm";
import { getProductionForUser } from "@/lib/production/store";
import { toolByName } from "@/lib/tools/registry";
import { creditsForToolCall, type ToolCreditOptions } from "@/lib/tools/tool-credits";
import { conceptsToMake, conceptVideoInput } from "@/lib/studio/source-work";
import { readJobInput } from "@/lib/video/job-status";
import { quoteLayoutStyle } from "@/lib/video/layout/request";
import { GRAPHICS_MODEL } from "@/lib/video/graphics/options";
import { stillPictureCount } from "@/lib/video/script-markup";
import { probeUpload } from "@/lib/video/compose/upload-file";
import { DEFAULT_SWAP_METHOD, isSwapEngine, isSwapMethod, swapCredits, swapEngineFor, swapResolutionFor } from "@/lib/video/swap";
import { keptSeconds, type ClipRange } from "@/lib/video/clip-edit";

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const asRecord = (input: unknown): Record<string, unknown> =>
  input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};

/** Price a retry or a production approval from the saved job. Null when it can't be priced. */
export const lookupCredits = async (userId: string, name: string, input: Record<string, unknown>) => {
  if (toolByName(name)?.videoMode === "swap") {
    // Billed by the performance video's length, read from the upload itself. Demo jobs are free.
    if (!hasOpenRouterKey()) return 0;
    const key = text(input.mediaKey);
    if (!key) return null;
    const probe = await probeUpload(userId, key);
    if (!probe.hasVideo || !(probe.durationSec > 0)) return null;
    const keep = Array.isArray(input.keep) ? (input.keep as ClipRange[]) : null;
    const seconds = keep && keep.length > 0 ? keptSeconds(keep) : probe.durationSec;
    const engine = swapEngineFor(
      isSwapMethod(input.method) ? input.method : DEFAULT_SWAP_METHOD,
      isSwapEngine(input.swapModel) ? input.swapModel : undefined,
    );
    return swapCredits(seconds, swapResolutionFor(text(input.tier) || undefined), engine);
  }
  if (toolByName(name)?.videoMode === "motion-graphics") {
    // Made from a recording: billed by its length. A script or a brief was already priced from the input.
    const key = text(input.mediaKey);
    if (!key) return null;
    const probe = await probeUpload(userId, key);
    if (!probe.hasAudio || !(probe.durationSec > 0)) return null;
    return videoJobCredits({ demo: !hasOpenRouterKey(), mode: "motion-graphics", modelSlug: GRAPHICS_MODEL, length: Math.round(probe.durationSec) });
  }
  if (name === "apply_layout_style") {
    try {
      return (await quoteLayoutStyle(userId, text(input.videoId), input)).credits;
    } catch {
      return null;
    }
  }
  if (name === "edit_add_shot") {
    const projectId = text(input.projectId);
    if (!projectId) return null;
    try {
      return await addedShotsCredits(userId, projectId, {
        script: text(input.script),
        modelId: text(input.model) || undefined,
        plan: Array.isArray(input.plan) ? (input.plan as AddedShotPlan[]) : undefined,
      });
    } catch {
      return null;
    }
  }
  if (name === "make_source_videos") {
    const ids = Array.isArray(input.conceptIds) ? input.conceptIds.map(text) : [];
    const { chosen } = await conceptsToMake(userId, text(input.sourceId), ids);
    const prices = chosen.map((concept) => creditsForToolCall("make_motion_graphics", conceptVideoInput(concept), { demo: !hasOpenRouterKey() }));
    return prices.reduce<number | null>((sum, price) => (sum === null || price === null ? null : sum + price), 0);
  }
  if (name === "retry_video") {
    const id = text(input.videoId);
    if (!id) return null;
    const job = await db.videoJob.findFirst({ where: { id, userId }, select: { input: true } });
    if (!job) return null;
    const stored = readJobInput(job.input);
    return videoJobCredits({
      demo: !hasOpenRouterKey(),
      mode: stored.mode || undefined,
      pictures: stillPictureCount(stored),
      tier: stored.tier || undefined,
      modelSlug: stored.model || undefined,
      resolution: stored.resolution || undefined,
      length: stored.length,
      referenceCount: stored.referenceKeys.length,
      songReady: Boolean(stored.songId),
      cuts: stored.cuts,
    });
  }
  if (name === "production_refilm_shot") {
    const id = text(input.productionId);
    const production = id ? await getProductionForUser(userId, id) : null;
    if (!production) return null;
    return refilmCredits(production.id, text(input.shotId), text(input.model) || undefined);
  }
  if (name === "approve_production" || name === "regenerate_production") {
    const id = text(input.productionId);
    if (!id) return null;
    const production = await getProductionForUser(userId, id);
    if (!production) return null;
    return estimateProductionCredits(production.id);
  }
  return null;
};

/**
 * Credits one tool call will hold: priced from the input, or from the saved job when the input can't tell.
 * Null means unknown. Tools that don't spend return 0.
 */
export const priceToolCall = async (
  userId: string,
  toolName: string,
  toolInput: unknown,
  options: Omit<ToolCreditOptions, "demo"> = {},
) => {
  const definition = toolByName(toolName);
  if (!definition?.effects.spendsCredits) return 0;
  const row = asRecord(toolInput);
  const credits = creditsForToolCall(toolName, row, { ...options, demo: !hasOpenRouterKey() });
  if (credits !== null) return credits;
  try {
    return await lookupCredits(userId, toolName, row);
  } catch (error) {
    console.error(`Could not price ${toolName}`, error);
    return null;
  }
};
