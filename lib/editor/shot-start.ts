import "server-only";
import { db } from "@/lib/db";
import { extractFrameAt, extractLastFrame } from "@/lib/production/review/frames";
import { getUpload, putUpload } from "@/lib/storage/s3";
import { uploadObjectKey } from "@/lib/storage/upload-key";
import { footageKey, sourceFootageKey } from "@/lib/video/footage";
import { readJobInput } from "@/lib/video/job-status";
import { isVideoId, readVideoMedia } from "@/lib/video/media-store";
import { lastShownSource, mainTrackEnd, shotEndLine } from "./append-shot";
import type { Asset, Timeline } from "./schema";

/** What a new shot carries over from the video it continues. */
export interface ShotDefaults {
  /** The video these come from. */
  videoId: string;
  mode: string;
  model: string;
  tier: string;
  format: string;
  characterId: string;
  characterLookId: string;
  /** The premade voice the video speaks in. Empty for the character's own. */
  voiceId: string;
  presetId: string;
  /** The drawn picture of the character a skit was filmed from, so a new shot shows the same one. */
  stillKey: string;
  smoothTransitions: boolean | null;
  /** The END of the video's last planned shot, when the timeline shows it to its last frame. */
  lastShotEnd: string;
}

const videoIdOf = (asset: Asset | undefined) =>
  asset?.source.type === "video" || asset?.source.type === "voice" ? asset.source.videoId : null;

const artifactsOf = (artifacts: unknown) =>
  artifacts && typeof artifacts === "object" && !Array.isArray(artifacts) ? (artifacts as Record<string, unknown>) : {};

/**
 * The settings a new shot takes: from the video the timeline ends on when it was made here, so a
 * shot added after another added shot carries on from it, otherwise from the project's own video.
 */
export const shotDefaultsFor = async (
  userId: string,
  project: { sourceVideoId: string | null; timeline: Timeline },
): Promise<ShotDefaults | null> => {
  const last = mainTrackEnd(project.timeline);
  const lastAsset = last?.item.kind === "video" ? project.timeline.assets.find((asset) => asset.id === (last.item as { assetId: string }).assetId) : undefined;
  const candidates = [videoIdOf(lastAsset), project.sourceVideoId].filter((id): id is string => Boolean(id && isVideoId(id)));
  for (const videoId of candidates) {
    const job = await db.videoJob.findFirst({ where: { id: videoId, userId }, select: { input: true, artifacts: true } });
    if (!job) continue;
    const input = readJobInput(job.input);
    const artifacts = artifactsOf(job.artifacts);
    const beats = Array.isArray(artifacts.beats) ? artifacts.beats.filter((beat): beat is string => typeof beat === "string") : [];
    const source = lastShownSource(project.timeline);
    const shownToEnd = videoId === videoIdOf(lastAsset) && Boolean(source?.toFileEnd);
    return {
      videoId,
      mode: input.mode,
      model: input.model,
      tier: input.tier,
      format: input.format,
      characterId: input.characterId,
      characterLookId: input.characterLookId,
      voiceId: input.voiceId,
      presetId: input.presetId,
      stillKey: typeof artifacts.stillKey === "string" ? artifacts.stillKey : "",
      smoothTransitions: input.smoothTransitions,
      lastShotEnd: shownToEnd && beats.length > 0 ? shotEndLine(beats.at(-1)!) : "",
    };
  }
  return null;
};

const fileOf = async (asset: Asset) => {
  if (asset.source.type === "video") {
    if (!isVideoId(asset.source.videoId)) return null;
    const key = asset.source.layer === "source" ? sourceFootageKey(asset.source.videoId) : footageKey(asset.source.videoId);
    return readVideoMedia(key);
  }
  if (asset.source.type === "upload") return (await getUpload(asset.source.key)).bytes;
  return null;
};

/**
 * The exact frame the timeline's main track ends on, saved as one of this person's pictures, so a
 * new shot starts on it. Null when the track is empty or ends on something that isn't a filmed clip.
 */
export const saveLastShownFrame = async (userId: string, timeline: Timeline): Promise<string | null> => {
  const shown = lastShownSource(timeline);
  if (!shown) return null;
  const bytes = await fileOf(shown.asset);
  if (!bytes) return null;
  const frame = shown.toFileEnd ? await extractLastFrame(bytes) : await extractFrameAt(bytes, shown.atSec);
  const key = uploadObjectKey(userId, "png");
  await putUpload(key, frame.bytes, "image/png");
  return key;
};
