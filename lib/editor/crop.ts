import type { CSSProperties } from "react";
import type { Crop, FitMode, Focus } from "./schema";

export interface Size {
  width: number;
  height: number;
}

/** The smallest crop, in percent of each side. */
export const MIN_CROP = 5;

export const CROP_RATIOS = ["9:16", "4:5", "1:1", "16:9"] as const;
export type CropRatio = (typeof CROP_RATIOS)[number];

const FULL: Crop = { x: 0, y: 0, w: 100, h: 100 };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;

/** A crop that stays inside the media. Undefined when it is all of it, so an uncropped clip stores nothing. */
export const tidyCrop = (crop: Crop): Crop | undefined => {
  const w = clamp(crop.w, MIN_CROP, 100);
  const h = clamp(crop.h, MIN_CROP, 100);
  const next = { x: round(clamp(crop.x, 0, 100 - w)), y: round(clamp(crop.y, 0, 100 - h)), w: round(w), h: round(h) };
  return next.w >= 99.95 && next.h >= 99.95 ? undefined : next;
};

const ratioValue = (ratio: CropRatio) => {
  const [width, height] = ratio.split(":").map(Number) as [number, number];
  return width / height;
};

/** Percent of width per percent of height that gives `ratio` on media of this size. */
export const cropSlope = (ratio: CropRatio, media: Size) => ratioValue(ratio) / (media.width / media.height);

/** The largest crop of this shape, in the middle of the media. */
export const cropToRatio = (ratio: CropRatio, media: Size): Crop => {
  const slope = cropSlope(ratio, media);
  const w = Math.min(100, 100 * slope);
  const h = Math.min(100, 100 / slope);
  return { x: round((100 - w) / 2), y: round((100 - h) / 2), w: round(w), h: round(h) };
};

export const moveCrop = (crop: Crop | undefined, dx: number, dy: number): Crop => {
  const from = crop ?? FULL;
  return { ...from, x: clamp(from.x + dx, 0, 100 - from.w), y: clamp(from.y + dy, 0, 100 - from.h) };
};

export type CropHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Drags one edge or corner; the opposite one stays put. With `slope` the shape is kept, from a corner. */
export const resizeCrop = (crop: Crop | undefined, handle: CropHandle, dx: number, dy: number, slope?: number): Crop => {
  const from = crop ?? FULL;
  const right = from.x + from.w;
  const bottom = from.y + from.h;
  const west = handle.includes("w");
  const north = handle.includes("n");
  const roomX = west ? right : 100 - from.x;
  const roomY = north ? bottom : 100 - from.y;
  let w = handle.includes("e") ? from.w + dx : west ? from.w - dx : from.w;
  let h = handle.includes("s") ? from.h + dy : north ? from.h - dy : from.h;
  if (slope && handle.length === 2) {
    const most = Math.min(roomX, roomY * slope);
    const least = Math.min(most, Math.max(MIN_CROP, MIN_CROP * slope));
    w = clamp(Math.max(w, h * slope), least, most);
    h = w / slope;
  } else {
    w = clamp(w, MIN_CROP, roomX);
    h = clamp(h, MIN_CROP, roomY);
  }
  return { x: west ? right - w : from.x, y: north ? bottom - h : from.y, w, h };
};

/** The size of what's left of the media after its crop. */
export const croppedSize = (media: Size, crop: Crop | undefined): Size =>
  crop ? { width: media.width * (crop.w / 100), height: media.height * (crop.h / 100) } : media;

/** CSS that shows only the crop, filling its box, for a file whose size isn't known. */
export const cropViewBox = (crop: Crop) =>
  `inset(${crop.y}% ${round(100 - crop.x - crop.w)}% ${round(100 - crop.y - crop.h)}% ${crop.x}%)`;

/** Safari and Firefox don't know object-view-box. */
export const knowsViewBox = () =>
  typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("object-view-box", "inset(0%)");

/** Where the whole media goes inside a box that hides what sticks out, so that only its crop shows. */
export const cropPlacement = (input: { crop: Crop; media: Size; box: Size; fit: FitMode; focus?: Focus }): CSSProperties => {
  const { crop, media, box, fit, focus = { x: 50, y: 50 } } = input;
  const cropped = croppedSize(media, crop);
  const scaleX = box.width / cropped.width;
  const scaleY = box.height / cropped.height;
  const scale = fit === "cover" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const left = (box.width - cropped.width * scale) * (focus.x / 100) - media.width * (crop.x / 100) * scale;
  const top = (box.height - cropped.height * scale) * (focus.y / 100) - media.height * (crop.y / 100) * scale;
  const share = (value: number, of: number) => `${Number(((value / of) * 100).toFixed(4))}%`;
  return {
    position: "absolute",
    left: share(left, box.width),
    top: share(top, box.height),
    width: share(media.width * scale, box.width),
    height: share(media.height * scale, box.height),
    maxWidth: "none",
    objectFit: "fill",
    // A contained crop is smaller than its box, so the media around it is cut off here.
    clipPath: `inset(${crop.y}% ${round(100 - crop.x - crop.w)}% ${round(100 - crop.y - crop.h)}% ${crop.x}%)`,
  };
};
