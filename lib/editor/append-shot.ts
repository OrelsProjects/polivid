import { sourceFrameAt } from "./clip-time";
import { FPS } from "@/lib/video/schema";
import { addAsset, addItem, createImageItem, createVideoItem } from "./operations";
import { makeTrack, type Asset, type Timeline, type TimelineItem } from "./schema";

/** The main video track: the first track that holds pictures. A new shot continues it. */
export const mainTrack = (timeline: Timeline) => timeline.tracks.find((track) => track.kind === "visual") ?? null;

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
  // The frame shown last, plus one: a clip can be slowed, frozen or run backwards.
  const stops = Math.round(sourceFrameAt(last.item, last.item.durationInFrames - 1)) + 1;
  return {
    asset,
    atSec: stops / FPS,
    // A clip shown to the end of its file starts the shot on the file's own last frame.
    toFileEnd: asset.durationInFrames == null || stops >= asset.durationInFrames,
  };
};

/**
 * The timeline with this clip laid over the main track from `from`, covering it while it plays. It goes
 * on the first free video track above, or on a new one that stays under the titles drawn on top.
 */
export const placeOverMainTrack = (timeline: Timeline, asset: Asset, from: number, durationInFrames?: number) => {
  const item: TimelineItem = asset.kind === "image" ? createImageItem(asset, from) : createVideoItem(asset, from);
  if (durationInFrames) item.durationInFrames = durationInFrames;
  const visual = timeline.tracks.filter((track) => track.kind === "visual");
  const free = visual
    .slice(1)
    .find((track) => !track.locked && !track.hidden && track.items.every((other) => other.from >= endOf(item) || endOf(other) <= item.from));
  const withAsset = addAsset(timeline, asset);
  if (free) return { timeline: addItem(withAsset, item, free.id), itemId: item.id };
  const layer = makeTrack("visual", "Overlay");
  const at = timeline.tracks.reduce((last, track, index) => (track.kind === "visual" ? index + 1 : last), 0);
  const tracks = [...timeline.tracks.slice(0, at), layer, ...timeline.tracks.slice(at)];
  return { timeline: addItem({ ...withAsset, tracks }, item, layer.id), itemId: item.id };
};

/** The timeline with this clip placed right after the main track's last clip. */
export const appendAtMainTrackEnd = (timeline: Timeline, asset: Asset, durationInFrames?: number) => {
  const track = mainTrack(timeline);
  if (!track) throw new Error("This project has no video track.");
  const from = mainTrackEnd(timeline)?.end ?? 0;
  const item: TimelineItem = asset.kind === "image" ? createImageItem(asset, from) : createVideoItem(asset, from);
  if (durationInFrames) item.durationInFrames = durationInFrames;
  return { timeline: addItem(addAsset(timeline, asset), item, track.id), itemId: item.id };
};

/** A planned shot's `END:` line: what its last frame shows, so a shot that follows can start there. */
export const shotEndLine = (shot: string) => shot.match(/^END:\s*(.+)$/m)?.[1]?.trim() ?? "";
