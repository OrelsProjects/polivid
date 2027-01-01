import type { CSSProperties } from "react";
import { FPS } from "@/lib/video/schema";
import type { Effects, LookId, Movement } from "./schema";

/** Ready-made colour treatments. The sliders work on top of them. */
export const LOOKS: Record<LookId, { name: string; filter: string }> = {
  vivid: { name: "Vivid", filter: "saturate(1.45) contrast(1.1)" },
  warm: { name: "Warm", filter: "sepia(0.28) saturate(1.3) brightness(1.03)" },
  cool: { name: "Cool", filter: "hue-rotate(180deg) sepia(0.25) hue-rotate(180deg) saturate(1.1)" },
  vintage: { name: "Vintage", filter: "sepia(0.55) contrast(0.92) brightness(1.05) saturate(1.1)" },
  faded: { name: "Faded", filter: "contrast(0.78) brightness(1.12) saturate(0.75)" },
  dreamy: { name: "Dreamy", filter: "brightness(1.12) contrast(0.88) saturate(1.25) blur(1.2px)" },
  bw: { name: "B&W", filter: "grayscale(1)" },
  noir: { name: "Noir", filter: "grayscale(1) contrast(1.5) brightness(0.88)" },
  // These also bend the color curves, see LOOK_CURVES.
  cinematic: { name: "Cinematic", filter: "contrast(1.08) saturate(1.08)" },
  film: { name: "Film print", filter: "saturate(0.94)" },
  bleach: { name: "Bleach bypass", filter: "saturate(0.42) contrast(1.35) brightness(1.02)" },
  golden: { name: "Golden hour", filter: "saturate(1.15) brightness(1.03)" },
  night: { name: "Day for night", filter: "brightness(0.62) contrast(1.12) saturate(0.55)" },
  pastel: { name: "Pastel", filter: "saturate(0.8) contrast(0.84) brightness(1.1)" },
  sickly: { name: "Sickly green", filter: "saturate(0.7) contrast(1.12) brightness(0.92)" },
  sepia: { name: "Sepia", filter: "grayscale(0.85) sepia(0.75) contrast(0.95)" },
};

export const MOVEMENT_NAMES: Record<Movement, string> = { shake: "Shake", pulse: "Pulse", flicker: "Flicker", glitch: "Glitch", handheld: "Handheld", strobe: "Strobe" };

/** How a look bends the picture's colors. Amounts are the same as the sliders', as a share of 1. */
interface ColorCurves {
  /** Above 0: teal in the dark half, orange in the bright half. */
  split?: number;
  shadows?: number;
  highlights?: number;
  tint?: number;
  fade?: number;
  /** Multiplies red, green and blue. */
  balance?: [number, number, number];
}

const LOOK_CURVES: Partial<Record<LookId, ColorCurves>> = {
  cinematic: { split: 0.6 },
  film: { split: 0.2, fade: 0.3, highlights: -0.25, balance: [1.02, 1, 0.96] },
  golden: { balance: [1.08, 1, 0.8], highlights: 0.15 },
  night: { balance: [0.66, 0.82, 1.16], shadows: -0.2 },
  pastel: { fade: 0.35, shadows: 0.3 },
  sickly: { balance: [0.96, 1.05, 0.82], shadows: -0.2 },
};

/** Blur at 100, in pixels of the finished frame. */
const MAX_BLUR = 40;

/** Without the settings that change nothing. Undefined when none is left. */
export const tidyEffects = (effects: Effects): Effects | undefined => {
  const kept = Object.fromEntries(Object.entries(effects).filter(([, value]) => value !== undefined && value !== 0 && value !== false));
  return Object.keys(kept).length > 0 ? (kept as Effects) : undefined;
};

const number = (value: number) => Number(value.toFixed(3));

/** Worked out from the frame number alone, so the export draws the same movement as the preview. */
const movementAt = (movement: Movement | undefined, frame: number): { transform?: string; filter?: string } => {
  if (movement === "shake") {
    // Never further than the extra 5% of size hides.
    const x = (Math.sin(frame * 1.7) + Math.sin(frame * 2.9 + 1)) * 0.9;
    const y = (Math.sin(frame * 2.3 + 2) + Math.sin(frame * 1.3)) * 0.9;
    return { transform: `scale(1.05) translate(${number(x)}%, ${number(y)}%)` };
  }
  if (movement === "handheld") {
    // Slow, uneven drift, as if the camera were held.
    const x = Math.sin(frame * 0.061) * 0.7 + Math.sin(frame * 0.143 + 1.3) * 0.35;
    const y = Math.sin(frame * 0.083 + 0.7) * 0.6 + Math.sin(frame * 0.171) * 0.3;
    return { transform: `scale(1.04) translate(${number(x)}%, ${number(y)}%) rotate(${number(Math.sin(frame * 0.047) * 0.35)}deg)` };
  }
  if (movement === "strobe") {
    // Five flashes in two seconds: under the three a second that can set off a seizure.
    return frame % 12 < 2 ? { filter: "brightness(1.9) contrast(1.1)" } : {};
  }
  if (movement === "pulse") {
    const beat = (frame % (FPS / 2)) / (FPS / 2);
    return { transform: `scale(${number(1 + 0.06 * (1 - beat) ** 2)})` };
  }
  if (movement === "flicker") {
    return { filter: `brightness(${number(1 + 0.1 * Math.sin(frame * 2.1) + 0.08 * Math.sin(frame * 5.3 + 1))})` };
  }
  if (movement === "glitch") {
    // A short burst, a little under once a second.
    const at = frame % 26;
    if (at >= 5) return {};
    const side = at % 2 === 0 ? 1 : -1;
    return { transform: `scale(1.08) translateX(${side * 3}%)`, filter: `hue-rotate(${side * 70}deg) saturate(2) contrast(1.25)` };
  }
  return {};
};

const CURVE_STEPS = 16;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** One color channel's curve as an SVG table. `side` is how the split pushes it: red up in the bright half, blue down. */
const channelCurve = (curves: Required<ColorCurves>, channel: 0 | 1 | 2) => {
  const side = [1, 0.1, -1][channel]!;
  const tint = [0.05, -0.12, 0.05][channel]! * curves.tint;
  return Array.from({ length: CURVE_STEPS + 1 }, (_, index) => {
    const x = index / CURVE_STEPS;
    const bent =
      x +
      curves.shadows * x * (1 - x) ** 2 +
      curves.highlights * x ** 2 * (1 - x) +
      side * curves.split * 0.9 * (2 * x - 1) * x * (1 - x);
    const balanced = clamp01(bent) * curves.balance[channel] * (1 + tint);
    return number(clamp01(0.16 * curves.fade + balanced * (1 - 0.2 * curves.fade)));
  }).join(" ");
};

export interface Grade {
  /** Table values for the red, green and blue curves. Null when the colors aren't bent. */
  curves: [string, string, string] | null;
  /** A color matrix that turns the screen color see-through. Null without one. */
  key: string | null;
}

/** The part of the effects that CSS filters can't do, drawn as an SVG filter. Null when there is none. */
export const gradeOf = (effects: Effects | undefined): Grade | null => {
  if (!effects) return null;
  const look = (effects.look && LOOK_CURVES[effects.look]) || {};
  const share = (value: number | undefined) => (value ?? 0) / 100;
  const curves: Required<ColorCurves> = {
    split: look.split ?? 0,
    shadows: (look.shadows ?? 0) + share(effects.shadows),
    highlights: (look.highlights ?? 0) + share(effects.highlights),
    tint: (look.tint ?? 0) + share(effects.tint),
    fade: Math.min(1, (look.fade ?? 0) + share(effects.fade)),
    balance: look.balance ?? [1, 1, 1],
  };
  const bent = Boolean(curves.split || curves.shadows || curves.highlights || curves.tint || curves.fade || look.balance);
  if (!bent && !effects.key) return null;
  return {
    curves: bent ? [channelCurve(curves, 0), channelCurve(curves, 1), channelCurve(curves, 2)] : null,
    key: effects.key ? keyMatrix(effects.key, (effects.keyStrength ?? 50) / 100) : null,
  };
};

/**
 * Alpha falls as the screen color stands out from the other two channels. The screen channel is also
 * pulled a little toward them, which takes the colored edge off hair and shoulders.
 */
const keyMatrix = (color: "green" | "blue", strength: number) => {
  const steep = number(2 + 5 * strength);
  const room = number(1 + steep * 0.12);
  const half = number(steep / 2);
  const keep = number(1 - 0.24 * strength);
  const pull = number(0.12 * strength);
  return color === "green"
    ? `1 0 0 0 0  ${pull} ${keep} ${pull} 0 0  0 0 1 0 0  ${half} ${-steep} ${half} 0 ${room}`
    : `1 0 0 0 0  0 1 0 0 0  ${pull} ${pull} ${keep} 0 0  ${half} ${half} ${-steep} 0 ${room}`;
};

const warmthFilter = (warmth: number) => {
  const amount = number((Math.abs(warmth) / 100) * 0.55);
  return warmth > 0
    ? `sepia(${amount}) saturate(${number(1 + amount * 0.6)})`
    : `hue-rotate(180deg) sepia(${amount}) hue-rotate(180deg)`;
};

/**
 * What to draw the clip with at this frame of it, or null when it has no effects.
 * `pixel` is the size of one pixel of the finished frame where this is drawn, for a smaller preview.
 * `gradeId` is the id of the SVG filter that draws `gradeOf` the same effects.
 */
export const effectStyle = (effects: Effects | undefined, frame: number, pixel = 1, gradeId?: string): CSSProperties | null => {
  if (!effects) return null;
  const { look, brightness = 0, contrast = 0, saturation = 0, warmth = 0, blur = 0, mirror, movement } = effects;
  const moving = movementAt(movement, frame);
  const filters = [
    gradeId ? `url(#${gradeId})` : "",
    look ? LOOKS[look].filter : "",
    brightness ? `brightness(${number(1 + brightness / 125)})` : "",
    contrast ? `contrast(${number(1 + contrast / 125)})` : "",
    saturation ? `saturate(${number(1 + saturation / 100)})` : "",
    warmth ? warmthFilter(warmth) : "",
    blur ? `blur(${number((blur / 100) * MAX_BLUR * pixel)}px)` : "",
    moving.filter ?? "",
  ].filter(Boolean);
  const transforms = [
    moving.transform ?? "",
    // A blurred edge fades out. Drawing it a little larger keeps that outside the frame.
    blur ? `scale(${number(1 + (blur / 100) * 0.16)})` : "",
    mirror ? "scaleX(-1)" : "",
  ].filter(Boolean);
  return {
    width: "100%",
    height: "100%",
    position: "relative",
    ...(filters.length > 0 ? { filter: filters.join(" ") } : {}),
    ...(transforms.length > 0 ? { transform: transforms.join(" ") } : {}),
  };
};

/** The darkened corners, drawn over the clip. Null without a vignette. */
export const vignetteStyle = (effects: Effects | undefined, opacity = 1): CSSProperties | null =>
  effects?.vignette
    ? {
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        opacity,
        background: `radial-gradient(ellipse at center, transparent 42%, rgba(0, 0, 0, ${number((effects.vignette / 100) * 0.9)}) 115%)`,
      }
    : null;
