import { FPS } from "@/lib/video/schema";
import { addAsset, addItem, createVideoItem } from "./operations";
import type { Asset, Timeline, TimelineItem } from "./schema";

/** The main video track: the first track that holds pictures. A new shot continues it. */
const mainTrack = (timeline: Timeline) => timeline.tracks.find((track) => track.kind === "visual") ?? null;

const endOf = (item: TimelineItem) => item.from + item.durationInFrames;

/** The clip the main track ends on, and the frame it ends at. Null when the track is empty. */
export const mainTrackEnd = (timeline: Timeline): { item: TimelineItem; end: number } | null => {
  const track = mainTrack(timeline);
  if (!track || track.items.length === 0) return null;
  const item = track.items.reduce((last, next) => (endOf(next) >= endOf(last) ? next : last));
  return { item, end: endOf(item) };
};

/**
 * Where in its own file the main track's last clip stops, in seconds: the frame a new shot starts on.
 * Null when the track ends on something that isn't a filmed clip, such as a picture or a drawn scene.
 */
export const lastShownSource = (timeline: Timeline): { asset: Asset; atSec: number; toFileEnd: boolean } | null => {
  const last = mainTrackEnd(timeline);
  if (!last || last.item.kind !== "video") return null;
  const asset = timeline.assets.find((entry) => entry.id === (last.item as { assetId: string }).assetId);
  if (!asset || asset.kind !== "video") return null;
  const stops = last.item.trimStart + last.item.durationInFrames;
  return {
    asset,
    atSec: stops / FPS,
    // A clip shown to the end of its file starts the shot on the file's own last frame.
    toFileEnd: asset.durationInFrames == null || stops >= asset.durationInFrames,
  };
};

/** The timeline with this clip placed right after the main track's last clip. */
export const appendAtMainTrackEnd = (timeline: Timeline, asset: Asset) => {
  const track = mainTrack(timeline);
  if (!track) throw new Error("This project has no video track.");
  const item = createVideoItem(asset, mainTrackEnd(timeline)?.end ?? 0);
  return { timeline: addItem(addAsset(timeline, asset), item, track.id), itemId: item.id };
};

/** A planned shot's `END:` line: what its last frame shows, so a shot that follows can start there. */
export const shotEndLine = (shot: string) => shot.match(/^END:\s*(.+)$/m)?.[1]?.trim() ?? "";
