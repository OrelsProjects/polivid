import "server-only";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { lastFramePictures } from "@/lib/production/review/frames";
import { putUpload } from "@/lib/storage/s3";
import { uploadPrefix } from "@/lib/storage/upload-key";
import { hasFootage, withFootageFile } from "./footage";
import { assertVideoId, deleteVideoMedia, hasVideoMedia, isVideoId, putVideoMedia, readVideoMedia } from "./media-store";

/** The exact final frame, lossless and full size. It sits beside the footage, so it's deleted with it. */
const lastFrameKey = (id: string) => `${assertVideoId(id)}.last.png`;
const lastFramePreviewKey = (id: string) => `${assertVideoId(id)}.last.jpg`;

/**
 * Saves a clip's final frame beside it. The worker does this for every finished video, because the
 * web server has no ffmpeg to do it when asked. A frame from an earlier cut never outlives that cut.
 */
export const storeLastFrame = async (id: string, sourceFile?: string): Promise<void> => {
  if (!sourceFile) return withFootageFile(id, (file) => storeLastFrame(id, file));
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-last-"));
  try {
    const { png, jpg } = await lastFramePictures(sourceFile, dir);
    await putVideoMedia(lastFramePreviewKey(id), new Uint8Array(await readFile(jpg)), "image/jpeg");
    await putVideoMedia(lastFrameKey(id), new Uint8Array(await readFile(png)), "image/png");
  } catch (error) {
    await Promise.all([lastFrameKey(id), lastFramePreviewKey(id)].map((key) => deleteVideoMedia(key).catch(() => undefined)));
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** The small copy of a video's last frame, for an agent to look at. */
export const readLastFramePreview = async (id: string) => (isVideoId(id) ? readVideoMedia(lastFramePreviewKey(id)) : null);

/**
 * Puts a video's last frame among this person's pictures and returns its upload key, so a new video can
 * start on it. The key follows from the video's id: asking again gives the same picture, not another copy.
 * Null when no frame is saved. The caller checks that the video is theirs.
 */
export const copyLastFrameToUploads = async (userId: string, id: string): Promise<string | null> => {
  const bytes = await readVideoMedia(lastFrameKey(id));
  if (!bytes) return null;
  const key = `${uploadPrefix(userId)}${id.toLowerCase()}.png`;
  await putUpload(key, bytes, "image/png");
  return key;
};

const WAIT_MS = 5_000;

/**
 * Saves the last frame of finished videos that don't have one, newest first and one at a time. Covers
 * videos made before frames were saved, and any that failed. It waits whenever `busy` says videos are
 * being made, because the worker is a small machine.
 */
export const backfillLastFrames = async (busy: () => boolean) => {
  const videos = await db.video.findMany({ where: { status: "ready" }, select: { id: true }, orderBy: { createdAt: "desc" } });
  let saved = 0;
  let failed = 0;
  for (const { id } of videos) {
    if (!isVideoId(id)) continue;
    try {
      if ((await hasVideoMedia(lastFrameKey(id))) || !(await hasFootage(id))) continue;
      while (busy()) await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
      await storeLastFrame(id);
      saved += 1;
    } catch (error) {
      failed += 1;
      console.error("Could not save a video's last frame", { id, error });
    }
  }
  return { saved, failed };
};
