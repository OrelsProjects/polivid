import "server-only";
import { capabilityById } from "@/lib/production/capabilities";
import { getUpload, toDataUrl } from "@/lib/storage/s3";
import type { VideoFormat } from "@/lib/video/schema";
import { generateStill } from "./generate";
import { imageModelById, SEEDANCE_STILL_MODEL } from "./models";
import { checkSeedancePicture } from "./provenance-store";

export const seedreamSlug = () => capabilityById(imageModelById(SEEDANCE_STILL_MODEL)!.capabilityId)!.modelId;

/** Asks Seedream for the same picture, so a frame we took ourselves can carry a face into Seedance. */
export const REDRAW_PROMPT =
  "Redraw this exact picture: the same people, faces, expressions, pose, clothes, place, light, colours and framing. Change nothing. No text, no watermark, no logo.";

export const OWN_LOOK_PROMPT = [
  "A photo of the person from the subject reference pictures, exactly as they look there: the same face, hair, skin, build and outfit, in the same style as those pictures.",
  "One person only, standing, facing the camera, plain light background.",
  "No text, letters, logos or watermarks.",
].join("\n");

/** A Seedream copy of a picture already in memory. Returns the saved still and its exact bytes. */
export const seedreamRedraw = (userId: string, picture: { bytes: Uint8Array; mime: string }, format: VideoFormat) =>
  generateStill(userId, {
    modelSlug: seedreamSlug(),
    prompt: REDRAW_PROMPT,
    format,
    refs: [{ role: "subject_ref", bytes: picture.bytes, mime: picture.mime }],
  });

/**
 * A Seedream redraw of a frame PoliVid took itself, such as the last frame of the previous shot,
 * so the next Seedance shot can start on it. Pictures the person picked are refused instead, with a fix.
 */
export const seedanceFrameDataUrl = async (userId: string, frameDataUrl: string, format: VideoFormat) => {
  const match = frameDataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) throw new Error("The frame to start from could not be read.");
  const made = await seedreamRedraw(userId, { mime: match[1]!, bytes: Buffer.from(match[2]!, "base64") }, format);
  return toDataUrl(made.bytes, made.contentType);
};

/** An upload key Seedance takes, redrawing the picture with Seedream when it would be refused. */
export const seedanceReadyKey = async (userId: string, key: string, format: VideoFormat) => {
  const file = await getUpload(key);
  const verdict = await checkSeedancePicture(userId, key, file.bytes);
  if (verdict.ok) return key;
  const made = await seedreamRedraw(userId, { bytes: file.bytes, mime: file.contentType }, format);
  return made.imageKey;
};

/** Whether every one of these uploads is a fresh, unmodified Seedream still. */
export const allSeedanceReady = async (userId: string, keys: readonly string[]) => {
  for (const key of keys) {
    if (!(await checkSeedancePicture(userId, key)).ok) return false;
  }
  return true;
};
