import { averageSpeed, isSilencedByTiming } from "./clip-time";
import { findItem, type Timeline } from "./schema";

export const SNAP_TOLERANCE_PX = 8;

export const snapCandidates = (timeline: Timeline, playheadFrame: number, excludeItemIds: Iterable<string> = []) => {
  const skip = new Set(excludeItemIds);
  const edges = [0, Math.max(0, playheadFrame)];
  for (const track of timeline.tracks) {
    for (const item of track.items) {
      if (skip.has(item.id)) continue;
      edges.push(item.from, item.from + item.durationInFrames);
    }
  }
  return edges;
};

/**
 * Starts that put a video clip and its separated sound back in sync: where the clip would play the
 * same moment of the file as the other one does.
 */
export const syncCandidates = (timeline: Timeline, itemId: string) => {
  const item = findItem(timeline, itemId)?.item;
  if (item?.kind !== "video" && item?.kind !== "audio") return [];
  if (isSilencedByTiming(item)) return [];
  const speed = averageSpeed(item);
  const other = item.kind === "video" ? "audio" : "video";
  return timeline.tracks.flatMap((track) =>
    track.items.flatMap((entry) => {
      if (entry.kind !== other || entry.assetId !== item.assetId || isSilencedByTiming(entry) || averageSpeed(entry) !== speed) return [];
      const from = Math.round(entry.from + (item.trimStart - entry.trimStart) / speed);
      return from >= 0 ? [from] : [];
    }),
  );
};

export const snapFrame = (frame: number, candidates: number[], pixelsPerFrame: number, tolerancePx = SNAP_TOLERANCE_PX) => {
  const tolerance = Math.max(1, Math.round(tolerancePx / Math.max(pixelsPerFrame, 0.25)));
  let best = frame;
  let bestDist = tolerance + 1;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - frame);
    if (distance < bestDist) {
      best = candidate;
      bestDist = distance;
    }
  }
  return best;
};
