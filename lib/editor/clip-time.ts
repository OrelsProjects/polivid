/**
 * Which moment of its file a clip shows at each frame, for clips that play faster, slower, backwards,
 * at a changing speed, or not at all. Everything is in frames at the timeline's rate.
 */
import type { TimelineItem, VideoItem } from "./schema";

interface Trimmed {
  durationInFrames: number;
  trimStart: number;
}

type Timed = Pick<VideoItem, "trimStart" | "durationInFrames" | "speed" | "speedTo" | "reverse" | "freeze">;

/** Any clip will do: one without these settings plays as filmed. */
type Clip = TimelineItem | Timed | Trimmed;

const timing = (item: Clip): Timed => item as Timed;

/** Speed at the clip's first and last frame. The same unless it is a speed ramp. */
export const clipSpeeds = (item: Clip) => {
  const { speed = 1, speedTo, freeze } = timing(item);
  if (freeze) return { start: 0, end: 0 };
  return { start: speed, end: speedTo ?? speed };
};

export const averageSpeed = (item: Clip) => {
  const { start, end } = clipSpeeds(item);
  return (start + end) / 2;
};

/** True when the speed changes over the clip, or it runs backwards: each frame is then placed on its own. */
export const isRemapped = (item: Clip) => {
  const { start, end } = clipSpeeds(item);
  return start !== end || (timing(item).reverse === true && !timing(item).freeze);
};

/** A clip whose own sound can't be played: backwards, ramped, or held still. */
export const isSilencedByTiming = (item: Clip) => isRemapped(item) || timing(item).freeze === true;

/** How much of the file the clip has gone through after `frames`, not rounded. */
const travelled = (item: Clip, frames: number) => {
  const { start, end } = clipSpeeds(item);
  const length = Math.max(1, timing(item).durationInFrames);
  return start * frames + ((end - start) * frames * frames) / (2 * length);
};

/** How many frames of the file the clip plays. 0 for a held frame. */
export const sourceSpan = (item: Clip) => travelled(item, timing(item).durationInFrames);

/** The speed at this frame of the clip. */
export const speedAt = (item: Clip, frame: number) => {
  const { start, end } = clipSpeeds(item);
  return start + (end - start) * Math.min(1, Math.max(0, frame / Math.max(1, timing(item).durationInFrames)));
};

/** The frame of the file shown at this frame of the clip. */
export const sourceFrameAt = (item: Clip, frame: number) => {
  const { trimStart = 0, reverse, freeze } = timing(item);
  if (freeze) return trimStart;
  if (reverse) return Math.max(trimStart, trimStart + sourceSpan(item) - 1 - travelled(item, frame));
  return trimStart + travelled(item, frame);
};

/** The longest this clip can run with `available` frames of its file. Null when nothing limits it. */
export const longestFor = (item: Clip, available: number): number | null => {
  const speed = averageSpeed(item);
  return speed <= 0 ? null : Math.max(1, Math.floor(available / speed + 1e-6));
};

/**
 * The clip cut down, or extended, to start `delta` frames later than it does now while its end stays.
 * Only the timing settings and the length change; the caller moves it.
 */
export const timingFromStart = <T extends Trimmed>(item: T, delta: number): T => {
  const span = sourceSpan(item);
  const length = item.durationInFrames - delta;
  const { start, end } = clipSpeeds(item);
  const reverse = timing(item).reverse;
  const next = { ...item, durationInFrames: length };
  // A ramp that loses its beginning starts at the speed it had reached there.
  if (start !== end && delta > 0) (next as Timed).speed = speedAt(item, delta);
  if (!timing(item).freeze && !reverse) next.trimStart = Math.round(item.trimStart + span - sourceSpan(next));
  return next;
};

/** The clip cut down, or extended, to run `length` frames from the same start. */
export const timingToLength = <T extends Trimmed>(item: T, length: number): T => {
  const { start, end } = clipSpeeds(item);
  const next = { ...item, durationInFrames: length };
  if (start !== end && length < item.durationInFrames) (next as Timed).speedTo = speedAt(item, length);
  // Backwards, the end of the clip is the beginning of its file.
  if (timing(item).reverse && !timing(item).freeze) next.trimStart = Math.round(item.trimStart + sourceSpan(item) - sourceSpan(next));
  return next;
};
