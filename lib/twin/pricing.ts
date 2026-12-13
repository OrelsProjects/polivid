/**
 * Twin Video tiers and prices. sync.so bills per frame at 25 frames a second, whatever the resolution,
 * so Low and Pro cost the same and differ only in the size of the base footage sent to it.
 * Credits follow the rule every mode uses: 100 credits for each dollar the provider charges.
 * Prices are sync.so's Hobbyist and Creator plan rates, read 2026-12-13.
 */
import type { VideoTier } from "@/lib/video/modes";
import { TWIN_MAX_SECONDS } from "./types";

export type TwinSyncModel = "lipsync-2" | "lipsync-2-pro";

export const TWIN_USD_PER_SECOND: Record<TwinSyncModel, number> = {
  "lipsync-2": 0.05,
  "lipsync-2-pro": 0.08325,
};

export interface TwinTierSpec {
  syncModel: TwinSyncModel;
  /** What the job records as its model. */
  slug: string;
  name: string;
  resolution: "720p" | "1080p";
  usdPerSecond: number;
  strength: string;
}

export const TWIN_TIERS: Record<VideoTier, TwinTierSpec> = {
  low: {
    syncModel: "lipsync-2",
    slug: "sync/lipsync-2",
    name: "sync lipsync-2",
    resolution: "720p",
    usdPerSecond: TWIN_USD_PER_SECOND["lipsync-2"],
    strength: "Your footage at 720p. Same price as Pro.",
  },
  pro: {
    syncModel: "lipsync-2",
    slug: "sync/lipsync-2",
    name: "sync lipsync-2",
    resolution: "1080p",
    usdPerSecond: TWIN_USD_PER_SECOND["lipsync-2"],
    strength: "Your own footage at 1080p, lips matched to the new words.",
  },
  ultra: {
    syncModel: "lipsync-2-pro",
    slug: "sync/lipsync-2-pro",
    name: "sync lipsync-2-pro",
    resolution: "1080p",
    usdPerSecond: TWIN_USD_PER_SECOND["lipsync-2-pro"],
    strength: "Sharper teeth and mouth detail at 1080p.",
  },
};

export const TWIN_MODEL_SLUGS = [...new Set(Object.values(TWIN_TIERS).map((tier) => tier.slug))];

export const isTwinModelSlug = (slug: string | null | undefined) => TWIN_MODEL_SLUGS.includes(slug ?? "");

export const twinTier = (tier: string | null | undefined): TwinTierSpec =>
  TWIN_TIERS[tier === "low" || tier === "ultra" ? tier : "pro"];

/** The sync.so model a stored job slug names. */
export const twinSyncModel = (slug: string): TwinSyncModel => (slug.endsWith("lipsync-2-pro") ? "lipsync-2-pro" : "lipsync-2");

/** Provider dollars for a Twin Video this many seconds long. */
export const twinUsd = (seconds: number, tier: string | null | undefined) =>
  Math.max(0, Math.min(seconds, TWIN_MAX_SECONDS)) * twinTier(tier).usdPerSecond;
