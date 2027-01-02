import { useId, type CSSProperties, type ReactNode } from "react";
import { cropPlacement, cropViewBox, knowsViewBox, type Size } from "@/lib/editor/crop";
import { effectStyle, gradeOf } from "@/lib/editor/effects";
import { FULL_REGION } from "@/lib/editor/layout-box";
import type { Asset, ImageItem, VideoItem } from "@/lib/editor/schema";
import { GradeFilter } from "./grade-filter";

/**
 * A picture or a clip with its crop and effects, drawn the same way by the export, the player and
 * the paused preview. `style` is how the media sits in its box without them. A clip with neither
 * is drawn exactly as it was before they existed.
 */
export function MediaBox({
  item,
  asset,
  frame,
  localFrame,
  style,
  children,
}: {
  item: VideoItem | ImageItem;
  asset: Asset | null;
  /** The finished frame, in pixels. */
  frame: Size;
  /** Frames since the clip started. */
  localFrame: number;
  style: CSSProperties;
  children: (style: CSSProperties) => ReactNode;
}) {
  const filterId = `grade-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { crop, effects } = item;
  const grade = gradeOf(effects);
  const region = item.region ?? FULL_REGION;
  const size = asset?.width && asset.height ? { width: asset.width, height: asset.height } : null;
  const media =
    crop && (size || !knowsViewBox()) ? (
      <div style={{ ...style, position: "relative", overflow: "hidden" }}>
        {children(
          cropPlacement({
            crop,
            media: size ?? frame,
            box: { width: (region.w / 100) * frame.width, height: (region.h / 100) * frame.height },
            fit: item.transform.fit,
            focus: item.focus,
          }),
        )}
      </div>
    ) : (
      // object-view-box needs no size, but shows what was cut off beside a crop that doesn't fill its box.
      children(crop ? { ...style, objectFit: "cover", objectViewBox: cropViewBox(crop) } : style)
    );
  const treated = effectStyle(effects, localFrame, 1, grade ? filterId : undefined);
  if (!treated) return media;
  return (
    <>
      {grade ? <GradeFilter id={filterId} grade={grade} /> : null}
      <div style={treated}>{media}</div>
    </>
  );
}
