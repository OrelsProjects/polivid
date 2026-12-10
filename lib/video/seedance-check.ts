import "server-only";
import { showsLifelikeFace } from "@/lib/images/real-face";
import { checkSeedancePicture } from "@/lib/images/provenance-store";
import { getUpload } from "@/lib/storage/s3";
import { SeedanceFaceError } from "./seedance-guard";
import type { VideoFormat } from "./schema";

/**
 * The first of these pictures Seedance would refuse as a face, as an error that carries the call
 * that gets past it when there is one. Null when none would be. A Seedream still drawn from references
 * only counts when it shows a lifelike face: drawn characters and empty scenes film fine.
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
    if (verdict.ok) continue;
    if (verdict.reason === "references") {
      const file = await getUpload(picture.key);
      if (!(await showsLifelikeFace(file.bytes, file.contentType))) continue;
    }
    return new SeedanceFaceError(picture.key, verdict.reason, verdict.prompt, format, picture.characterId);
  }
  return null;
};

/**
 * Checks the bytes about to be sent, so a still changed since it was made never reaches Seedance.
 * One drawn from references was already looked at when the video was requested.
 */
export const assertSeedanceBytes = async (userId: string, key: string, bytes: Uint8Array, format?: VideoFormat) => {
  const verdict = await checkSeedancePicture(userId, key, bytes);
  if (!verdict.ok && verdict.reason !== "references") throw new SeedanceFaceError(key, verdict.reason, verdict.prompt, format);
};
