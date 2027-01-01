import { FPS, type VideoFormat } from "@/lib/video/schema";
import { keyframesFrom, levelsFrom } from "./animate";
import { isSilencedByTiming, longestFor, sourceSpan, timingFromStart, timingToLength } from "./clip-time";
import {
  assetById,
  defaultTextAnimation,
  defaultTextStyle,
  defaultTransform,
  findItem,
  findTrack,
  hasTrimStart,
  itemFitsTrack,
  makeTrack,
  newId,
  type Asset,
  type AudioItem,
  type ImageItem,
  type TextItem,
  type Timeline,
  type TimelineItem,
  type Track,
  type TrackKind,
  type VideoItem,
} from "./schema";

const clone = (timeline: Timeline): Timeline => structuredClone(timeline);

export const replaceTrack = (timeline: Timeline, trackId: string, next: Track): Timeline => ({
  ...timeline,
  tracks: timeline.tracks.map((track) => (track.id === trackId ? next : track)),
});

export const replaceItem = (timeline: Timeline, itemId: string, next: TimelineItem): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  return replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: found.track.items.map((item) => (item.id === itemId ? next : item)),
  });
};

export const assertUnlocked = (track: Track) => {
  if (track.locked) throw new Error("This track is locked.");
};

const sourceLimit = (timeline: Timeline, item: TimelineItem) => {
  if (item.kind === "video" || item.kind === "audio") {
    const asset = assetById(timeline, item.assetId);
    return asset?.durationInFrames ?? null;
  }
  if (item.kind === "scene") {
    return Math.max(1, Math.round(item.scene.durationSec * FPS));
  }
  return null;
};

const clampTrimmed = (item: TimelineItem, limit: number | null): TimelineItem => {
  if (!hasTrimStart(item) || limit == null) return item;
  const maxDuration = longestFor(item, limit - item.trimStart);
  if (maxDuration === null || item.durationInFrames <= maxDuration) return item;
  return { ...item, durationInFrames: maxDuration };
};

const isBackwards = (item: TimelineItem) => item.kind === "video" && item.reverse === true;

/** How much longer a clip can get at each end before its file runs out, in frames of the timeline. Null for no limit. */
export const spareFrames = (timeline: Timeline, item: TimelineItem): { start: number | null; end: number | null } => {
  if (!hasTrimStart(item)) return { start: null, end: null };
  const limit = sourceLimit(timeline, item);
  const span = sourceSpan(item);
  const room = (available: number) => {
    const longest = longestFor(item, available);
    return longest === null ? null : Math.max(0, longest - item.durationInFrames);
  };
  const before = room(item.trimStart + span);
  const after = limit === null ? null : room(limit - item.trimStart);
  return isBackwards(item) ? { start: after, end: before } : { start: before, end: after };
};

/** What a clip's moves, volume line and timed words become when it starts `delta` frames later. */
const innerFromStart = <T extends TimelineItem>(item: T, delta: number): T => {
  const next = { ...item };
  if ("keyframes" in next && next.keyframes && "transform" in next) next.keyframes = keyframesFrom(next, delta);
  if ("levels" in next && next.levels) next.levels = levelsFrom(next.levels, delta);
  return next;
};

/** The clip starting `delta` frames later than it does, with its end where it was. */
export const fromLaterStart = <T extends TimelineItem>(item: T, delta: number): T => {
  const timed = hasTrimStart(item) ? timingFromStart(item, delta) : { ...item, durationInFrames: item.durationInFrames - delta };
  // Worked out from the clip as it was: that's what its moves are timed to.
  const { keyframes, levels } = innerFromStart(item, delta) as Partial<VideoItem>;
  return { ...timed, from: item.from + delta, ...(keyframes ? { keyframes } : {}), ...(levels ? { levels } : {}) };
};

/** The clip running `length` frames from where it starts. */
export const toLength = <T extends TimelineItem>(item: T, length: number): T =>
  hasTrimStart(item) ? timingToLength(item, length) : { ...item, durationInFrames: length };

export const addAsset = (timeline: Timeline, asset: Asset): Timeline => {
  if (timeline.assets.some((entry) => entry.id === asset.id)) return timeline;
  return { ...timeline, assets: [...timeline.assets, asset] };
};

export const addItem = (
  timeline: Timeline,
  item: TimelineItem,
  trackId?: string,
): Timeline => {
  const track =
    (trackId ? findTrack(timeline, trackId) : null) ??
    timeline.tracks.find((entry) => itemFitsTrack(item.kind, entry.kind) && !entry.locked) ??
    null;
  if (!track) throw new Error("No unlocked track can hold this clip.");
  if (!itemFitsTrack(item.kind, track.kind)) throw new Error("That clip does not belong on this track.");
  assertUnlocked(track);
  const nextItem = clampTrimmed({ ...item, from: Math.max(0, item.from) }, sourceLimit(timeline, item));
  return replaceTrack(timeline, track.id, { ...track, items: [...track.items, nextItem] });
};

export const moveItem = (
  timeline: Timeline,
  itemId: string,
  from: number,
  trackId?: string,
): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  const target = trackId ? findTrack(timeline, trackId) : found.track;
  if (!target) return timeline;
  if (!itemFitsTrack(found.item.kind, target.kind)) {
    throw new Error("That clip does not belong on this track.");
  }
  assertUnlocked(found.track);
  if (target.id !== found.track.id) assertUnlocked(target);
  const nextItem = { ...found.item, from: Math.max(0, from) };
  if (target.id === found.track.id) {
    return replaceItem(timeline, itemId, nextItem);
  }
  const without = replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: found.track.items.filter((item) => item.id !== itemId),
  });
  const dest = findTrack(without, target.id);
  if (!dest) return without;
  return replaceTrack(without, dest.id, { ...dest, items: [...dest.items, nextItem] });
};

export const trimItem = (
  timeline: Timeline,
  itemId: string,
  edge: "start" | "end",
  nextFrame: number,
): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  const item = found.item;
  const end = item.from + item.durationInFrames;

  if (edge === "end") {
    const duration = Math.max(1, nextFrame - item.from);
    const room = spareFrames(timeline, item).end;
    return replaceItem(timeline, itemId, toLength(item, room === null ? duration : Math.min(duration, item.durationInFrames + room)));
  }

  // A clip can't start before its file does. Going further would slide what it plays out of place.
  const room = spareFrames(timeline, item).start;
  const earliest = room === null ? 0 : Math.max(0, item.from - room);
  const clampedFrom = Math.max(earliest, Math.min(nextFrame, end - 1));
  const delta = clampedFrom - item.from;
  if (delta === 0) return timeline;
  return replaceItem(timeline, itemId, fromLaterStart(item, delta));
};

/** One clip as two, meeting at a frame inside it. Nothing that starts or ends the clip happens at the join. */
export const halves = (item: TimelineItem, atFrame: number): [TimelineItem, TimelineItem] => {
  const length = atFrame - item.from;
  const left = { ...toLength(item, length), transitionOut: null };
  const right = { ...fromLaterStart(structuredClone(item), length), id: newId(), transitionIn: null };
  if (left.kind === "text" && right.kind === "text" && item.kind === "text") {
    left.animationOut = { type: "none", durationInFrames: 0 };
    right.animationIn = { type: "none", durationInFrames: 0 };
    if (item.words) {
      // Both halves keep the whole line, so the words stay timed to when they are said.
      right.words = item.words.map((word) => ({ ...word, from: Math.max(0, word.from - length), to: Math.max(0, word.to - length) }));
    }
  }
  if (left.kind === "audio" || left.kind === "video") {
    if (left.fadeOut) left.fadeOut = 0;
  }
  if (right.kind === "audio" || right.kind === "video") {
    if (right.fadeIn) right.fadeIn = 0;
  }
  return [left, right];
};

export const splitItem = (timeline: Timeline, itemId: string, atFrame: number): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  const item = found.item;
  if (atFrame <= item.from || atFrame >= item.from + item.durationInFrames) return timeline;
  const [left, right] = halves(item, atFrame);
  return replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: found.track.items.flatMap((entry) => (entry.id === itemId ? [left, right] : [entry])),
  });
};

export const deleteItem = (timeline: Timeline, itemId: string): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  return replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: found.track.items.filter((item) => item.id !== itemId),
  });
};

export const rippleDelete = (timeline: Timeline, itemId: string): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  const shift = found.item.durationInFrames;
  const cut = found.item.from;
  return replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: found.track.items
      .filter((item) => item.id !== itemId)
      .map((item) => (item.from >= cut ? { ...item, from: Math.max(0, item.from - shift) } : item)),
  });
};

export const duplicateItem = (timeline: Timeline, itemId: string): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  const copy: TimelineItem = {
    ...structuredClone(found.item),
    id: newId(),
    from: found.item.from + found.item.durationInFrames,
  };
  return replaceTrack(timeline, found.track.id, {
    ...found.track,
    items: [...found.track.items, copy],
  });
};

export const patchItem = (timeline: Timeline, itemId: string, patch: Partial<TimelineItem>): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  assertUnlocked(found.track);
  const next = { ...found.item, ...patch, id: found.item.id, kind: found.item.kind } as TimelineItem;
  return replaceItem(timeline, itemId, clampTrimmed(next, sourceLimit(timeline, next)));
};

/** Video clips closer than this to another sound go on a lane of their own, which leaves room to overlap them. */
const SOUND_LANE_GAP = FPS;

export const canSeparateSound = (timeline: Timeline, itemId: string) => {
  const found = findItem(timeline, itemId);
  return found?.item.kind === "video" && found.item.volume > 0 && !found.track.muted && !found.track.locked;
};

/**
 * Puts a video clip's sound on an audio track as a clip of its own, in sync, and silences the video
 * clip. Each can then be moved and trimmed without the other, as J-cuts and L-cuts need. The sound
 * plays from the same file, so nothing is copied. Neighbouring clips' sounds land on different lanes.
 */
export const separateSound = (timeline: Timeline, itemId: string): { timeline: Timeline; soundId: string } => {
  const found = findItem(timeline, itemId);
  if (found?.item.kind !== "video") throw new Error("Only a video clip's sound can be separated.");
  assertUnlocked(found.track);
  const item = found.item;
  if (item.volume === 0 || found.track.muted) throw new Error("This clip is silent, so there is no sound to separate.");
  if (isSilencedByTiming(item)) throw new Error("This clip plays at a changing speed, backwards or held still, so it has no sound.");
  const sound: AudioItem = {
    kind: "audio",
    id: newId(),
    from: item.from,
    durationInFrames: item.durationInFrames,
    transitionIn: null,
    transitionOut: null,
    assetId: item.assetId,
    trimStart: item.trimStart,
    volume: item.volume,
    fadeIn: item.fadeIn ?? 0,
    fadeOut: item.fadeOut ?? 0,
    ...(item.speed ? { speed: item.speed } : {}),
    ...(item.levels ? { levels: item.levels } : {}),
  };
  const end = item.from + item.durationInFrames;
  const hasRoom = (track: Track) =>
    track.kind === "audio" &&
    !track.locked &&
    !track.muted &&
    !track.hidden &&
    track.items.every((other) => other.from >= end + SOUND_LANE_GAP || other.from + other.durationInFrames <= item.from - SOUND_LANE_GAP);
  let next = replaceItem(timeline, itemId, { ...item, volume: 0 });
  let lane = next.tracks.find(hasRoom);
  if (!lane) {
    next = addTrack(next, "audio", "Clip sound");
    lane = next.tracks.at(-1)!;
  }
  return { timeline: replaceTrack(next, lane.id, { ...lane, items: [...lane.items, sound] }), soundId: sound.id };
};

export const addTrack = (timeline: Timeline, kind: TrackKind, name?: string): Timeline => {
  const label = name ?? (kind === "visual" ? "Video" : kind === "text" ? "Text" : "Audio");
  return { ...timeline, tracks: [...timeline.tracks, makeTrack(kind, label)] };
};

export const removeTrack = (timeline: Timeline, trackId: string): Timeline => {
  if (timeline.tracks.length <= 1) throw new Error("Keep at least one track.");
  const track = findTrack(timeline, trackId);
  if (!track) return timeline;
  assertUnlocked(track);
  return { ...timeline, tracks: timeline.tracks.filter((entry) => entry.id !== trackId) };
};

export const reorderTracks = (timeline: Timeline, trackId: string, toIndex: number): Timeline => {
  const fromIndex = timeline.tracks.findIndex((track) => track.id === trackId);
  if (fromIndex < 0) return timeline;
  const next = [...timeline.tracks];
  const [track] = next.splice(fromIndex, 1);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, track);
  return { ...timeline, tracks: next };
};

export const patchTrack = (
  timeline: Timeline,
  trackId: string,
  patch: Partial<Pick<Track, "name" | "muted" | "hidden" | "locked">>,
): Timeline => {
  const track = findTrack(timeline, trackId);
  if (!track) return timeline;
  return replaceTrack(timeline, trackId, { ...track, ...patch });
};

export const setFormat = (timeline: Timeline, format: VideoFormat): Timeline => ({
  ...timeline,
  format,
});

export const createVideoItem = (asset: Asset, from: number): VideoItem => ({
  kind: "video",
  id: newId(),
  from,
  durationInFrames: Math.max(1, asset.durationInFrames ?? FPS),
  transitionIn: null,
  transitionOut: null,
  assetId: asset.id,
  trimStart: 0,
  volume: 1,
  transform: defaultTransform(),
  opacity: 1,
});

export const createImageItem = (asset: Asset, from: number): ImageItem => ({
  kind: "image",
  id: newId(),
  from,
  durationInFrames: 3 * FPS,
  transitionIn: { type: "fade", durationInFrames: 8 },
  transitionOut: { type: "fade", durationInFrames: 8 },
  assetId: asset.id,
  transform: defaultTransform(),
  opacity: 1,
});

export const createAudioItem = (asset: Asset, from: number): AudioItem => ({
  kind: "audio",
  id: newId(),
  from,
  durationInFrames: Math.max(1, asset.durationInFrames ?? FPS),
  transitionIn: null,
  transitionOut: null,
  assetId: asset.id,
  trimStart: 0,
  volume: 1,
  fadeIn: 0,
  fadeOut: 0,
});

export const createTextItem = (from: number, text = "Title"): TextItem => ({
  kind: "text",
  id: newId(),
  from,
  durationInFrames: 3 * FPS,
  transitionIn: { type: "fade", durationInFrames: 8 },
  transitionOut: { type: "fade", durationInFrames: 8 },
  text,
  style: defaultTextStyle(),
  transform: defaultTransform(),
  animationIn: defaultTextAnimation(),
  animationOut: defaultTextAnimation(),
});

export const nudgeItem = (timeline: Timeline, itemId: string, frames: number): Timeline => {
  const found = findItem(timeline, itemId);
  if (!found) return timeline;
  return moveItem(timeline, itemId, Math.max(0, found.item.from + frames));
};

export { clone };
