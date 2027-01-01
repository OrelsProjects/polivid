"use client";

import { coverFrame } from "@/lib/editor/framing";
import { croppedSize } from "@/lib/editor/crop";
import { insideRegion } from "@/lib/editor/layout-box";
import { assetById, findItem, hasTransform, type Asset, type Crop, type FitMode, type Region, type Timeline } from "@/lib/editor/schema";
import { dimensionsFor } from "@/lib/video/schema";
import { useEditorSelection, useEditorTimeline } from "./editor-provider";

type Box = { width: number; height: number };

const TEXT_BOX: Box = { width: 80, height: 40 };
const FULL_FRAME: Box = { width: 100, height: 100 };

/** Size of the media's unscaled box as a percentage of the frame, or of its region when it has one. */
const mediaBox = (asset: Asset | null, fit: FitMode, timeline: Timeline, region?: Region, crop?: Crop): Box => {
  if (fit === "cover" || !asset?.width || !asset.height) return FULL_FRAME;
  const frame = dimensionsFor(timeline.format);
  const shown = croppedSize({ width: asset.width, height: asset.height }, crop);
  const mediaRatio = shown.width / shown.height;
  const frameRatio = region ? (frame.width * region.w) / (frame.height * region.h) : frame.width / frame.height;
  if (mediaRatio > frameRatio) return { width: 100, height: (frameRatio / mediaRatio) * 100 };
  return { width: (mediaRatio / frameRatio) * 100, height: 100 };
};

export function TransformOverlay() {
  const timeline = useEditorTimeline();
  const selection = useEditorSelection();
  if (!selection) return null;
  const found = findItem(timeline, selection.itemId);
  if (!found || !hasTransform(found.item)) return null;
  const { item } = found;
  const { x, y, scale, rotation, fit } = item.kind === "video" ? coverFrame(item.transform) : item.transform;
  const box = item.kind === "text" ? TEXT_BOX : mediaBox(assetById(timeline, item.assetId), fit, timeline, item.region, item.crop);
  const width = box.width * scale;
  const height = box.height * scale;
  // A clip in a region is moved and scaled inside its box, so the outline is placed in that box.
  const region = item.kind === "text" ? undefined : item.region;
  const outline = insideRegion(region, { left: 50 + x - width / 2, top: 50 + y - height / 2, width, height });

  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div
        className="absolute border-2 border-sky-400"
        style={{
          left: `${outline.left}%`,
          top: `${outline.top}%`,
          width: `${outline.width}%`,
          height: `${outline.height}%`,
          transform: `rotate(${rotation}deg)`,
        }}
      />
    </div>
  );
}
