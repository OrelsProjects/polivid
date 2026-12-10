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

export type SeedanceReason = "not_seedream" | "expired" | "modified" | "references";

/** Added to a saved generator when the picture was drawn from other pictures, as in "seedream-5-5+references". */
const FROM_REFERENCES = "+references";

/** How a picture's generator is saved: the model, and whether reference pictures went into it. */
export const savedGenerator = (generator: string, fromReferences: boolean) =>
  fromReferences ? `${generator}${FROM_REFERENCES}` : generator;

export const isFromReferences = (generator: string) => generator.endsWith(FROM_REFERENCES);

const modelOf = (generator: string) =>
  isFromReferences(generator) ? generator.slice(0, -FROM_REFERENCES.length) : generator;

export type SeedanceVerdict = { ok: true } | { ok: false; reason: SeedanceReason };

/**
 * Whether a picture saved with this generator can carry a face into Seedance: made by Seedream from
 * words alone. Seedance turns down a face Seedream drew from a reference picture, even when that
 * reference is itself a Seedream still Seedance accepts.
 */
export const isSeedanceSafeGenerator = (generator: string) => imageModelById(generator)?.seedanceSafe === true;

/**
 * Whether Seedance will take these bytes as a face: made by Seedream from words alone, less than 30
 * days ago, and still exactly the bytes the provider returned.
 */
export const seedanceVerdict = (
  record: ProvenanceRecord | null | undefined,
  bytes: Uint8Array,
  now: Date = new Date(),
): SeedanceVerdict => {
  if (!record || !isSeedanceSafeGenerator(modelOf(record.generator))) return { ok: false, reason: "not_seedream" };
  if (now.getTime() - record.createdAt.getTime() >= WINDOW_MS) return { ok: false, reason: "expired" };
  if (sha256Hex(bytes) !== record.sha256) return { ok: false, reason: "modified" };
  if (isFromReferences(record.generator)) return { ok: false, reason: "references" };
  return { ok: true };
};
