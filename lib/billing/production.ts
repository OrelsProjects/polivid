import "server-only";
import { hasOpenRouterKey } from "@/lib/ai/openrouter";
import { db } from "@/lib/db";
import { accountIdOf } from "@/lib/projects/account";
import { estimatePlanCost } from "@/lib/production/cost";
import { currentEntityData } from "@/lib/production/store";
import { approveGeneration, cloneProductionPlan, loadStructure } from "@/lib/production/jobs/coordinator";
import { readHints, shotUsdPerSecFor } from "@/lib/production/hints";
import type { DevelopOutput, InputRecord } from "@/lib/production/schema";
import { refundCredits, requireCredits, reserveCredits } from "./credits";
import { productionCredits, spentCredits } from "./estimate";
import { InsufficientCreditsError } from "./errors";

export const estimateProductionCredits = async (productionId: string) => {
  const production = await db.production.findUnique({ where: { id: productionId } });
  if (!production) return 0;
  const develop = await currentEntityData<DevelopOutput>(productionId, "script", "script");
  const structure = await loadStructure(productionId);
  if (!develop || !structure) return 0;
  const input = await currentEntityData<InputRecord>(productionId, "input", "input");
  const cost = estimatePlanCost({ develop, structure }, { shotUsdPerSec: shotUsdPerSecFor(readHints(input?.hints)) });
  return productionCredits(cost.total, !hasOpenRouterKey());
};

export const approveGenerationCharged = async (productionId: string, userId: string) => {
  const credits = await estimateProductionCredits(productionId);
  if (credits > 0) {
    await reserveCredits(userId, credits, {
      reason: "production_hold",
      refType: "production",
      refId: productionId,
      idempotencyKey: `production_hold:${productionId}`,
    });
    await db.production.update({ where: { id: productionId }, data: { creditsHeld: credits } });
  }
  try {
    return await approveGeneration(productionId);
  } catch (error) {
    if (credits > 0) {
      await refundCredits(userId, credits, {
        reason: "production_refund",
        refType: "production",
        refId: productionId,
        idempotencyKey: `production_refund:${productionId}:abort`,
        holdKey: `production_hold:${productionId}`,
      });
      await db.production.update({ where: { id: productionId }, data: { creditsHeld: 0 } });
    }
    throw error;
  }
};

export const regenerateGenerationCharged = async (sourceId: string, userId: string) => {
  const credits = await estimateProductionCredits(sourceId);
  if (credits > 0) await requireCredits(userId, credits);
  const id = await cloneProductionPlan(sourceId, userId);
  try {
    await approveGenerationCharged(id, userId);
    return { id };
  } catch (error) {
    if (!(error instanceof InsufficientCreditsError)) {
      const { updateProduction } = await import("@/lib/production/store");
      await updateProduction(id, { status: "failed", error: "Couldn't start generation." }).catch(() => undefined);
    }
    throw error;
  }
};

const latestHoldKey = async (productionId: string, userId: string) => {
  const hold = await db.creditLedger.findFirst({
    where: { userId: await accountIdOf(userId), refType: "production", refId: productionId, reason: "production_hold" },
    orderBy: { createdAt: "desc" },
  });
  return hold?.idempotencyKey.replace(/:(plan|bonus)$/, "") ?? `production_hold:${productionId}`;
};

export const settleProductionCredits = async (productionId: string) => {
  const production = await db.production.findUnique({ where: { id: productionId } });
  if (!production || production.creditsHeld <= 0) return;
  const unused = Math.max(0, production.creditsHeld - spentCredits(Number(production.spentUsd)));
  if (unused > 0) {
    const holdKey = await latestHoldKey(productionId, production.userId);
    await refundCredits(production.userId, unused, {
      reason: "production_refund",
      refType: "production",
      refId: productionId,
      idempotencyKey: `production_refund:${holdKey}`,
      holdKey,
    });
  }
  await db.production.update({ where: { id: productionId }, data: { creditsHeld: 0 } });
};

export { InsufficientCreditsError };
