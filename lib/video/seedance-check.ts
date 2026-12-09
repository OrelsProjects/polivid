import "server-only";
import { checkSeedancePicture } from "@/lib/images/provenance-store";
import { SeedanceFaceError } from "./seedance-guard";
import type { VideoFormat } from "./schema";

/**
 * The first of these pictures Seedance would refuse as a face, as an error that carries the one
 * call that fixes it. Null when every picture is a fresh, unmodified Seedream still.
 */
export const seedanceProblem = async (
  userId: string,
  pictures: readonly { key: string; characterId?: string }[],
  format?: VideoFormat,
) => {
  const seen = new Set<string>();
  for (const picture of pictures) {
    if (seen.has(picture.key)) continue;
    seen.add(picture.key);
    const verdict = await checkSeedancePicture(userId, picture.key);
    if (!verdict.ok) return new SeedanceFaceError(picture.key, verdict.reason, verdict.prompt, format, picture.characterId);
  }
  return null;
};

/** Checks the bytes about to be sent, so a still changed since it was made never reaches Seedance. */
export const assertSeedanceBytes = async (userId: string, key: string, bytes: Uint8Array, format?: VideoFormat) => {
  const verdict = await checkSeedancePicture(userId, key, bytes);
  if (!verdict.ok) throw new SeedanceFaceError(key, verdict.reason, verdict.prompt, format);
};
