/**
 * How a clip comes in and goes out. Each transition is worked out from how far along it is, so the
 * export, the player and the paused preview all draw the same thing.
 */
import type { CSSProperties } from "react";
import { ease } from "./animate";
import type { Direction, Transition, TransitionType } from "./schema";

export interface TransitionInfo {
  name: string;
  /**
   * `overlap`: both clips are on screen while it runs, so they have to overlap.
   * `cut`: each clip plays its own half, on its own side of the cut.
   */
  joins: "overlap" | "cut";
  /** A usual length, in seconds. */
  seconds: number;
  /** The way it moves when none is given. Unset when it has no direction. */
  direction?: Direction;
  /** When two clips are joined, does the outgoing one move as well, or is it just covered? */
  outgoing: boolean;
}

export const TRANSITIONS: Record<TransitionType, TransitionInfo> = {
  fade: { name: "Dissolve", joins: "overlap", seconds: 0.5, outgoing: false },
  slide: { name: "Slide", joins: "overlap", seconds: 0.4, direction: "left", outgoing: true },
  wipe: { name: "Wipe", joins: "overlap", seconds: 0.5, direction: "right", outgoing: false },
  zoom: { name: "Zoom", joins: "overlap", seconds: 0.4, outgoing: true },
  push: { name: "Push", joins: "overlap", seconds: 0.5, direction: "left", outgoing: true },
  cover: { name: "Cover", joins: "overlap", seconds: 0.45, direction: "left", outgoing: false },
  whip: { name: "Whip pan", joins: "overlap", seconds: 0.33, direction: "left", outgoing: true },
  blur: { name: "Blur dissolve", joins: "overlap", seconds: 0.5, outgoing: true },
  "soft-wipe": { name: "Soft wipe", joins: "overlap", seconds: 0.7, direction: "right", outgoing: false },
  iris: { name: "Iris", joins: "overlap", seconds: 0.7, outgoing: false },
  clock: { name: "Clock wipe", joins: "overlap", seconds: 0.7, outgoing: false },
  split: { name: "Split", joins: "overlap", seconds: 0.5, direction: "right", outgoing: false },
  spin: { name: "Spin", joins: "overlap", seconds: 0.4, outgoing: true },
  "cross-zoom": { name: "Cross zoom", joins: "overlap", seconds: 0.4, outgoing: true },
  glitch: { name: "Glitch", joins: "cut", seconds: 0.2, outgoing: true },
  "dip-black": { name: "Dip to black", joins: "cut", seconds: 0.5, outgoing: true },
  "dip-white": { name: "Dip to white", joins: "cut", seconds: 0.5, outgoing: true },
  flash: { name: "Flash", joins: "cut", seconds: 0.2, outgoing: true },
  "light-leak": { name: "Light leak", joins: "cut", seconds: 0.5, outgoing: true },
};

export interface TransitionFrame {
  style: CSSProperties;
  /** Drawn over the clip, such as the black of a dip. */
  overlay?: CSSProperties;
  /** Motion blur along the way it moves, in pixels of the finished frame. */
  smear?: { x: number; y: number };
}

const PLAIN: TransitionFrame = { style: {} };
const n = (value: number) => Number(value.toFixed(3));

const along = (direction: Direction) => ({
  x: direction === "left" ? -1 : direction === "right" ? 1 : 0,
  y: direction === "up" ? -1 : direction === "down" ? 1 : 0,
});

const shift = (direction: Direction, percent: number): CSSProperties => {
  const way = along(direction);
  return { transform: `translate(${n(way.x * percent)}%, ${n(way.y * percent)}%)` };
};

/** What is cut off so that the clip shows `shown` (0 to 1) of itself, growing toward `direction`. */
const revealed = (direction: Direction, shown: number) => {
  const cut = n((1 - shown) * 100);
  if (direction === "right") return `inset(0 ${cut}% 0 0)`;
  if (direction === "left") return `inset(0 0 0 ${cut}%)`;
  if (direction === "down") return `inset(0 0 ${cut}% 0)`;
  return `inset(${cut}% 0 0 0)`;
};

const OPPOSITE: Record<Direction, Direction> = { left: "right", right: "left", up: "down", down: "up" };

/** Motion blur at the fastest point of a whip, in pixels. */
const WHIP_SMEAR = 70;
const GLITCH_STEPS = [
  { x: 4, hue: 70, cut: [12, 46] },
  { x: -6, hue: -60, cut: [52, 20] },
  { x: 3, hue: 120, cut: [30, 8] },
  { x: -3, hue: -110, cut: [6, 70] },
] as const;

/**
 * The clip at `progress` of a transition: 0 is gone, 1 is fully there, on both edges.
 * `step` is the frame number, for the ones that jump about.
 */
export const transitionFrame = (transition: Transition, progress: number, edge: "in" | "out", step = 0): TransitionFrame => {
  if (progress >= 1) return PLAIN;
  const { type } = transition;
  const info = TRANSITIONS[type];
  const amount = 1 - progress;
  const coming = edge === "in";
  const direction = transition.direction ?? info.direction ?? "left";

  switch (type) {
    case "fade":
      return { style: { opacity: progress } };
    case "zoom": {
      const scale = coming ? 0.85 + 0.15 * progress : 1 + 0.12 * amount;
      return { style: { opacity: progress, transform: `scale(${scale})` } };
    }
    case "slide":
      // Comes in from the side it moves away from, and leaves on the other.
      return { style: shift(direction, (coming ? -1 : 1) * amount * 100) };
    case "wipe":
      return { style: { clipPath: revealed(coming ? direction : OPPOSITE[direction], progress) } };
    case "push":
    case "cover": {
      const moved = ease("ease-in-out", amount);
      return { style: shift(direction, (coming ? -1 : 1) * moved * 100) };
    }
    case "whip": {
      const moved = ease("ease-in-out", amount);
      const speed = 4 * progress * amount;
      const way = along(direction);
      return {
        style: shift(direction, (coming ? -1 : 1) * moved * 100),
        smear: { x: n(Math.abs(way.x) * WHIP_SMEAR * speed), y: n(Math.abs(way.y) * WHIP_SMEAR * speed) },
      };
    }
    case "blur":
      return {
        style: { opacity: coming ? progress : 1, filter: `blur(${n(36 * (coming ? amount : Math.min(1, amount * 1.4)))}px)`, transform: "scale(1.06)" },
      };
    case "soft-wipe": {
      // The edge is a quarter of the frame wide, and starts fully outside it.
      const at = n(progress * 125);
      const toward = { right: "to right", left: "to left", down: "to bottom", up: "to top" }[coming ? direction : OPPOSITE[direction]];
      const mask = `linear-gradient(${toward}, #000 ${n(at - 25)}%, transparent ${at}%)`;
      return { style: { maskImage: mask, WebkitMaskImage: mask } };
    }
    case "iris":
      // 72% of the frame's diagonal measure reaches every corner.
      return { style: { clipPath: `circle(${n(ease("ease-in-out", progress) * 72)}% at 50% 50%)` } };
    case "clock": {
      const mask = `conic-gradient(#000 ${n(progress * 360)}deg, transparent ${n(progress * 360)}deg)`;
      return { style: { maskImage: mask, WebkitMaskImage: mask } };
    }
    case "split": {
      const cut = n((1 - ease("ease-in-out", progress)) * 50);
      const upright = direction === "left" || direction === "right";
      return { style: { clipPath: upright ? `inset(0 ${cut}%)` : `inset(${cut}% 0)` } };
    }
    case "spin": {
      const turned = ease("ease-in", amount);
      return {
        style: { opacity: coming ? Math.min(1, progress * 2) : 1, transform: `rotate(${n((coming ? -1 : 1) * turned * 120)}deg) scale(${n(1 + turned * 1.2)})`, filter: `blur(${n(turned * 14)}px)` },
      };
    }
    case "cross-zoom": {
      const moved = ease("ease-in", amount);
      // Flies into the first clip and lands in the second.
      const scale = coming ? 1 - 0.3 * moved : 1 + 1.4 * moved;
      return { style: { opacity: coming ? Math.min(1, progress * 1.6) : 1, transform: `scale(${n(Math.max(0.7, scale))})`, filter: `blur(${n(moved * 16)}px)` } };
    }
    case "glitch": {
      const jump = GLITCH_STEPS[Math.abs(Math.floor(step / 2)) % GLITCH_STEPS.length]!;
      const strong = 0.4 + 0.6 * amount;
      return {
        style: {
          transform: `scale(1.14) translateX(${n(jump.x * strong)}%)`,
          filter: `hue-rotate(${n(jump.hue * strong)}deg) saturate(2) contrast(1.3)`,
        },
        overlay: {
          background: "rgba(255, 255, 255, 0.28)",
          clipPath: `inset(${jump.cut[0]}% 0 ${Math.min(94 - jump.cut[0], jump.cut[1] + 30)}% 0)`,
          mixBlendMode: "difference",
        },
      };
    }
    case "dip-black":
      return { style: {}, overlay: { background: "#000", opacity: n(amount) } };
    case "dip-white":
      return { style: {}, overlay: { background: "#fff", opacity: n(amount) } };
    case "flash":
      // Hits at full strength on the cut and dies away quickly.
      return { style: {}, overlay: { background: "#fff", opacity: n(coming ? amount ** 2 : amount ** 4) } };
    case "light-leak": {
      const across = coming ? 40 + progress * 90 : amount * 40;
      return {
        style: {},
        overlay: {
          opacity: n(Math.min(1, amount * 1.3)),
          mixBlendMode: "screen",
          background: `radial-gradient(ellipse 90% 120% at ${n(across)}% 45%, rgb(255, 244, 214) 0%, rgb(255, 168, 62) 32%, rgb(214, 62, 20) 58%, rgba(90, 10, 0, 0) 88%)`,
        },
      };
    }
  }
};
