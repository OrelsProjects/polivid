/**
 * A fast way to render a timeline that is one video with things drawn over it.
 *
 * When a single source video fills the whole frame from the first frame to the last, unmoved and
 * playing straight through, nothing under it can show. Then only what sits above it (cards,
 * captions, labels) needs drawing: that is rendered on a transparent layer and laid over the
 * source video with ffmpeg, so the browser never decodes the video frame by frame.
 *
 * Nothing here touches the network or the disk, so it can be tested on its own.
 */
import { timelineDurationInFrames, type Focus, type Timeline, type TimelineItem, type VideoItem } from "./schema";

export interface OverlayPlan {
  /** The video under everything, by the asset's source video id. */
  videoId: string;
  /** Where the video is framed when its shape differs from the frame's. */
  focus: Focus;
  /** Only what's drawn over the video, with no sound. */
  overlay: Timeline;
  /** Frames the finished video runs. */
  durationInFrames: number;
}

/** Plays at another speed, moves, or mixes with what is under it, which only the full render can draw. */
export const isRetouched = (item: VideoItem) =>
  Boolean(item.speed || item.speedTo || item.reverse || item.freeze || item.keyframes?.length || item.blend || item.fadeIn || item.fadeOut || item.levels?.length);

/** A layer that changes the picture under it can't be drawn on a see-through background. */
const needsPicture = (item: TimelineItem) =>
  Boolean(("blend" in item && item.blend) || [item.transitionIn, item.transitionOut].some((edge) => edge?.type === "light-leak" || edge?.type === "glitch"));

const isPlainFullFrame = (item: VideoItem) =>
  !item.region &&
  !item.radius &&
  !item.motion &&
  !item.crop &&
  !item.effects &&
  !item.transitionIn &&
  !item.transitionOut &&
  item.opacity === 1 &&
  item.trimStart === item.from &&
  !isRetouched(item) &&
  item.transform.x === 0 &&
  item.transform.y === 0 &&
  item.transform.scale === 1 &&
  item.transform.rotation === 0 &&
  item.transform.fit === "cover";

/** True when the items cover every frame from 0 to `total` with no gap. */
const coversAll = (items: readonly TimelineItem[], total: number) => {
  let reached = 0;
  for (const item of [...items].sort((a, b) => a.from - b.from)) {
    if (item.from > reached) return false;
    reached = Math.max(reached, item.from + item.durationInFrames);
  }
  return reached >= total;
};

/**
 * The overlay plan for a timeline, or null when it can't be rendered this way and needs the full
 * render. Its sound must be that same video's own sound, played as it is.
 */
export const overlayPlan = (timeline: Timeline): OverlayPlan | null => {
  if (timeline.finish?.grain || timeline.finish?.letterbox) return null;
  const total = timelineDurationInFrames(timeline);
  const visual = timeline.tracks.filter((track) => !track.hidden && track.kind === "visual");
  // The lowest visual track made only of cuts of one video asset, playing straight through.
  const baseIndex = visual.findIndex((track) => {
    const first = track.items[0];
    return (
      first?.kind === "video" &&
      track.items.every((item) => item.kind === "video" && item.assetId === first.assetId && isPlainFullFrame(item))
    );
  });
  if (baseIndex < 0) return null;
  const base = visual[baseIndex]!;
  const assetId = (base.items[0] as VideoItem).assetId;
  const asset = timeline.assets.find((candidate) => candidate.id === assetId);
  if (!asset || asset.source.type !== "video" || !coversAll(base.items, total)) return null;
  const videoId = asset.source.videoId;

  // The sound must be that video's own, from its start, untouched: it's taken from the file as is.
  const sounds = timeline.tracks.filter((track) => track.kind === "audio" && !track.hidden && !track.muted).flatMap((track) => track.items);
  const ownSound = sounds.every((item) => {
    if (item.kind !== "audio" || item.from !== 0 || item.trimStart !== 0 || item.volume !== 1 || item.fadeIn || item.fadeOut || item.speed || item.levels?.length) return false;
    const source = timeline.assets.find((candidate) => candidate.id === item.assetId)?.source;
    return source?.type === "video" && source.videoId === videoId;
  });
  if (!ownSound) return null;

  // Everything under the video is hidden by it, so only the tracks above it are drawn.
  const baseAt = timeline.tracks.indexOf(base);
  const above = timeline.tracks.slice(baseAt + 1).filter((track) => !track.hidden && track.kind !== "audio" && track.items.length > 0);
  if (above.some((track) => track.items.some(needsPicture))) return null;
  const used = new Set(above.flatMap((track) => track.items.flatMap((item) => ("assetId" in item ? [item.assetId] : []))));
  const focus = (base.items[0] as VideoItem).focus ?? { x: 50, y: 50 };
  return {
    videoId,
    focus,
    overlay: { ...timeline, tracks: above, assets: timeline.assets.filter((candidate) => used.has(candidate.id)) },
    durationInFrames: total,
  };
};

/** ffmpeg's filter that frames the video like the editor does and lays the drawn layer over it. */
export const overlayFilter = (input: { width: number; height: number; fps: number; focus: Focus }) => {
  const x = Math.min(100, Math.max(0, input.focus.x)) / 100;
  const y = Math.min(100, Math.max(0, input.focus.y)) / 100;
  return [
    `[0:v]scale=${input.width}:${input.height}:force_original_aspect_ratio=increase,crop=${input.width}:${input.height}:(iw-ow)*${x}:(ih-oh)*${y},setsar=1,fps=${input.fps}[base]`,
    // The drawn layer can end before the video, when the last beat has nothing over it.
    "[base][1:v]overlay=0:0:eof_action=pass:format=auto,format=yuv420p[v]",
  ].join(";");
};
