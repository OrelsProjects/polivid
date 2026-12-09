import { createHash } from "node:crypto";
import { imageModelById } from "./models";

/** Seedance takes a Seedream face for this long after it was made. */
export const SEEDANCE_WINDOW_DAYS = 30;
const WINDOW_MS = SEEDANCE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export const sha256Hex = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

export interface ProvenanceRecord {
  generator: string;
  sha256: string;
  createdAt: Date;
  prompt?: string | null;
}

export type SeedanceReason = "not_seedream" | "expired" | "modified";

export type SeedanceVerdict = { ok: true } | { ok: false; reason: SeedanceReason };

/** Whether a picture made by this generator can carry a face into Seedance. */
export const isSeedanceSafeGenerator = (generator: string) => imageModelById(generator)?.seedanceSafe === true;

/**
 * Whether Seedance will take these bytes as a face: made by Seedream, less than 30 days ago, and
 * still exactly the bytes the provider returned. Anything else is refused before the provider is called.
 */
export const seedanceVerdict = (
  record: ProvenanceRecord | null | undefined,
  bytes: Uint8Array,
  now: Date = new Date(),
): SeedanceVerdict => {
  if (!record || !isSeedanceSafeGenerator(record.generator)) return { ok: false, reason: "not_seedream" };
  if (now.getTime() - record.createdAt.getTime() >= WINDOW_MS) return { ok: false, reason: "expired" };
  if (sha256Hex(bytes) !== record.sha256) return { ok: false, reason: "modified" };
  return { ok: true };
};
