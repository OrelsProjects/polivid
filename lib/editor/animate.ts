/** Positions, sizes and volumes that change over a clip, worked out from the frame number alone. */
import type { EasingId, Keyframe, Level, Transform } from "./schema";

const cubicBezier = (x1: number, y1: number, x2: number, y2: number) => (x: number) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const along = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (along(middle, x1, x2) < x) low = middle;
    else high = middle;
  }
  return along((low + high) / 2, y1, y2);
};

const CURVES: Record<EasingId, (progress: number) => number> = {
  linear: (progress) => Math.min(1, Math.max(0, progress)),
  "ease-in": cubicBezier(0.42, 0, 1, 1),
  "ease-out": cubicBezier(0, 0, 0.58, 1),
  "ease-in-out": cubicBezier(0.65, 0, 0.35, 1),
  // Nearly all of the move in the first third.
  snap: cubicBezier(0.16, 1, 0.3, 1),
  overshoot: cubicBezier(0.34, 1.56, 0.64, 1),
  hold: (progress) => (progress >= 1 ? 1 : 0),
};

export const ease = (id: EasingId | undefined, progress: number) => CURVES[id ?? "ease-in-out"](progress);

type Property = "x" | "y" | "scale" | "rotation" | "opacity";

const valueAt = (keyframes: readonly Keyframe[], property: Property, frame: number, base: number) => {
  let before: Keyframe | null = null;
  for (const point of keyframes) {
    if (point[property] === undefined) continue;
    if (point.at > frame) {
      const from = before?.[property] ?? base;
      const start = before?.at ?? 0;
      const progress = point.at === start ? 1 : (frame - start) / (point.at - start);
      return from + (point[property]! - from) * ease(point.ease, progress);
    }
    before = point;
  }
  return before?.[property] ?? base;
};

export const sortKeyframes = (keyframes: readonly Keyframe[]) => [...keyframes].sort((a, b) => a.at - b.at);

/** Where the clip sits at this frame of it, and how solid it is. Without keyframes, its own settings. */
export const animatedAt = (
  item: { transform: Transform; opacity?: number; keyframes?: readonly Keyframe[] },
  frame: number,
): { transform: Transform; opacity: number } => {
  const opacity = item.opacity ?? 1;
  const keyframes = item.keyframes;
  if (!keyframes?.length) return { transform: item.transform, opacity };
  const { transform } = item;
  return {
    transform: {
      ...transform,
      x: valueAt(keyframes, "x", frame, transform.x),
      y: valueAt(keyframes, "y", frame, transform.y),
      scale: Math.max(0.05, valueAt(keyframes, "scale", frame, transform.scale)),
      rotation: valueAt(keyframes, "rotation", frame, transform.rotation),
    },
    opacity: Math.min(1, Math.max(0, valueAt(keyframes, "opacity", frame, opacity))),
  };
};

/** The keyframes of the part of a clip that starts `delta` frames in, so a cut doesn't make the move jump. */
export const keyframesFrom = (
  item: { transform: Transform; opacity?: number; keyframes?: readonly Keyframe[] },
  delta: number,
): Keyframe[] | undefined => {
  if (!item.keyframes?.length) return undefined;
  const moved = item.keyframes.map((point) => ({ ...point, at: point.at - delta }));
  const later = moved.filter((point) => point.at > 0);
  if (delta <= 0) return moved.filter((point) => point.at >= 0);
  const { transform, opacity } = animatedAt(item, delta);
  const used = (property: Property) => item.keyframes!.some((point) => point[property] !== undefined);
  const first: Keyframe = { at: 0 };
  if (used("x")) first.x = transform.x;
  if (used("y")) first.y = transform.y;
  if (used("scale")) first.scale = transform.scale;
  if (used("rotation")) first.rotation = transform.rotation;
  if (used("opacity")) first.opacity = opacity;
  return [first, ...later];
};

/** What the volume is multiplied by at this frame of the clip. */
export const levelAt = (levels: readonly Level[] | undefined, frame: number) => {
  if (!levels?.length) return 1;
  let before: Level | null = null;
  for (const point of levels) {
    if (point.at > frame) {
      if (!before) return point.gain;
      return before.gain + ((point.gain - before.gain) * (frame - before.at)) / (point.at - before.at);
    }
    before = point;
  }
  return before!.gain;
};

/** The volume line of the part of a clip that starts `delta` frames in. */
export const levelsFrom = (levels: readonly Level[] | undefined, delta: number): Level[] | undefined => {
  if (!levels?.length) return undefined;
  return [{ at: 0, gain: levelAt(levels, Math.max(0, delta)) }, ...levels.map((point) => ({ ...point, at: point.at - delta })).filter((point) => point.at > 0)];
};
