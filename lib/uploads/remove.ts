import "server-only";
import { db } from "@/lib/db";
import { deleteUpload, getObjectIfExists, hasS3Config } from "@/lib/storage/s3";
import { readJobInput } from "@/lib/video/job-status";

/** True when a queued or running job still needs this upload. The worker reads it at filming time. */
const isUploadInActiveJob = async (userId: string, key: string) => {
  const jobs = await db.videoJob.findMany({
    where: { userId, status: { in: ["queued", "running"] } },
    select: { input: true },
  });
  return jobs.some((job) => {
    const input = readJobInput(job.input);
    return input.mediaKey === key || input.imageKey === key || input.referenceKeys.includes(key);
  });
};

/** Finds the first of these keys that is stored, with its bytes. */
export const firstStoredUpload = async (keys: readonly string[]) => {
  for (const key of keys) {
    const upload = await getObjectIfExists(key);
    if (upload) return { key, upload };
  }
  return null;
};

/**
 * Removes one upload from the library. `keys` are the places it may be stored, and must already be the
 * user's own. Videos that are still being made keep theirs.
 */
export const removeUpload = async (userId: string, keys: readonly string[]): Promise<"removed" | "missing" | "in_use"> => {
  if (keys.length === 0 || !hasS3Config()) return "missing";
  const found = await firstStoredUpload(keys);
  if (!found) return "missing";
  if (await isUploadInActiveJob(userId, found.key)) return "in_use";
  await deleteUpload(found.key);
  return "removed";
};
