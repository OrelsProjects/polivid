import "server-only";
import { showsLifelikeFace } from "@/lib/images/real-face";
import { checkSeedancePicture } from "@/lib/images/provenance-store";
import { getUpload } from "@/lib/storage/s3";
import { SeedanceFaceError } from "./seedance-guard";
import type { VideoFormat } from "./schema";

/** What the checks read and ask, swappable in tests so they run without a database or a paid model. */
export interface SeedanceCheckSteps {
  checkPicture: typeof checkSeedancePicture;
  readPicture: typeof getUpload;
  showsLifelikeFace: typeof showsLifelikeFace;
}

const LIVE_STEPS: SeedanceCheckSteps = { checkPicture: checkSeedancePicture, readPicture: getUpload, showsLifelikeFace };

/**
 * The first of these pictures Seedance would refuse as a face, as an error that carries the call
 * that gets past it when there is one. Null when none would be. Wherever a picture came from, it is
 * only refused when it shows a lifelike face: drawn characters and empty scenes go through.
 */
export const seedanceProblem = async (
  userId: string,
  pictures: readonly { key: string; characterId?: string }[],
  format?: VideoFormat,
  steps: SeedanceCheckSteps = LIVE_STEPS,
) => {
  const unique = pictures.filter((picture, index) => pictures.findIndex(({ key }) => key === picture.key) === index);
  const problems = await Promise.all(
    unique.map(async ({ key, characterId }) => {
      const verdict = await steps.checkPicture(userId, key);
      if (verdict.ok) return null;
      const file = await steps.readPicture(key);
      if (!(await steps.showsLifelikeFace(file.bytes, file.contentType))) return null;
      return new SeedanceFaceError(key, verdict.reason, verdict.prompt, format, characterId);
    }),
  );
  return problems.find((problem) => problem !== null) ?? null;
};

/**
 * Checks the bytes about to be sent, so a lifelike face in a still changed since it was made never
 * reaches Seedance. One drawn from references was already looked at when the video was requested.
 */
export const assertSeedanceBytes = async (
  userId: string,
  key: string,
  file: { bytes: Uint8Array; contentType: string },
  format?: VideoFormat,
  steps: Omit<SeedanceCheckSteps, "readPicture"> = LIVE_STEPS,
) => {
  const verdict = await steps.checkPicture(userId, key, file.bytes);
  if (verdict.ok || verdict.reason === "references") return;
  if (!(await steps.showsLifelikeFace(file.bytes, file.contentType))) return;
  throw new SeedanceFaceError(key, verdict.reason, verdict.prompt, format);
};
