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
};

export const MOVEMENT_NAMES: Record<Movement, string> = { shake: "Shake", pulse: "Pulse", flicker: "Flicker", glitch: "Glitch" };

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

const warmthFilter = (warmth: number) => {
  const amount = number((Math.abs(warmth) / 100) * 0.55);
  return warmth > 0
    ? `sepia(${amount}) saturate(${number(1 + amount * 0.6)})`
    : `hue-rotate(180deg) sepia(${amount}) hue-rotate(180deg)`;
};

/**
 * What to draw the clip with at this frame of it, or null when it has no effects.
 * `pixel` is the size of one pixel of the finished frame where this is drawn, for a smaller preview.
 */
export const effectStyle = (effects: Effects | undefined, frame: number, pixel = 1): CSSProperties | null => {
  if (!effects) return null;
  const { look, brightness = 0, contrast = 0, saturation = 0, warmth = 0, blur = 0, mirror, movement } = effects;
  const moving = movementAt(movement, frame);
  const filters = [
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
