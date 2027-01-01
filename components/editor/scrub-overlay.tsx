"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { assetById, type ImageItem, type Region, type Timeline, type TimelineItem, type Transform, type VideoItem } from "@/lib/editor/schema";
import { browserAssetUrl } from "@/lib/editor/asset-url";
import { animatedAt } from "@/lib/editor/animate";
import { sourceFrameAt } from "@/lib/editor/clip-time";
import { vignetteStyle } from "@/lib/editor/effects";
import { coverFrame } from "@/lib/editor/framing";
import { focusPosition, regionBoxStyle } from "@/lib/editor/layout-box";
import { dimensionsFor, FPS } from "@/lib/video/schema";
import { FinishLayers } from "./composition/finish-overlay";
import { imageMotionTransform, TextAtFrame } from "./composition/item-layers";
import { TransitionFrameBox } from "./composition/item-transition";
import { MediaBox } from "./composition/media-box";
import { ScrubStill } from "./composition/scrub-still";
import { useEditorPlayback, useEditorTimeline, useHoverFrame } from "./editor-provider";

const layerStyle = (transform: Transform, opacity: number) => ({
  position: "absolute" as const,
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  opacity,
  transform: `translate(${transform.x}%, ${transform.y}%) scale(${transform.scale}) rotate(${transform.rotation}deg)`,
});

const visibleItems = (timeline: Timeline, playheadFrame: number) => {
  const visible: TimelineItem[] = [];
  for (const track of timeline.tracks) {
    if (track.hidden) continue;
    for (const item of track.items) {
      if (playheadFrame < item.from || playheadFrame >= item.from + item.durationInFrames) continue;
      visible.push(item);
    }
  }
  return visible;
};

/** How a clip's picture sits in its box, as the render draws it at this frame. */
const mediaStyle = (item: VideoItem | ImageItem, localFrame: number) => ({
  width: "100%",
  height: "100%",
  objectFit: item.transform.fit,
  ...(item.focus ? { objectPosition: focusPosition(item.focus), transformOrigin: focusPosition(item.focus) } : {}),
  ...(item.motion ? { transform: imageMotionTransform(item.motion, localFrame / Math.max(1, item.durationInFrames - 1)) } : {}),
});

/** How much smaller the preview is than the finished frame. Null until it has been measured. */
const usePreviewScale = (frameWidth: number, shown: boolean) => {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setScale(node.clientWidth / frameWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [frameWidth, shown]);
  return { ref, scale };
};

const scrubVideoId = (timeline: Timeline, item: TimelineItem) => {
  if (item.kind !== "video") return null;
  const asset = assetById(timeline, item.assetId);
  return asset?.source.type === "video" ? asset.source.videoId : null;
};

export function ScrubOverlay() {
  const timeline = useEditorTimeline();
  const { playheadFrame, isPlaying } = useEditorPlayback();
  const hoverFrame = useHoverFrame();
  const frame = dimensionsFor(timeline.format);
  const previewFrame = hoverFrame ?? playheadFrame;
  const items = visibleItems(timeline, previewFrame);
  // Only legacy videos have scrub stills. Covering anything else would hide the paused player frame.
  const shown = !isPlaying && !items.some((item) => item.kind === "video" && !scrubVideoId(timeline, item));
  const { ref, scale } = usePreviewScale(frame.width, shown);
  if (!shown) return null;
  /** A layer in its region box, as the render draws it. */
  const placed = (item: { id: string; region?: Region; radius?: number }, layer: ReactNode) => {
    const box = regionBoxStyle(item, frame);
    return box ? (
      <div key={item.id} style={box}>
        {layer}
      </div>
    ) : (
      layer
    );
  };

  /** One clip as the render draws it at this frame, before its way in or out. */
  const layerOf = (item: TimelineItem) => {
    const localFrame = previewFrame - item.from;
    const asset = "assetId" in item ? assetById(timeline, item.assetId) : null;

    if (item.kind === "video") {
      const videoId = scrubVideoId(timeline, item);
      if (!videoId) return null;
      const { transform, opacity } = animatedAt(item, localFrame);
      const vignette = vignetteStyle(item.effects, opacity);
      return placed(
        item,
        <div key={item.id} style={{ position: "absolute", inset: 0 }}>
          <div style={{ ...layerStyle(coverFrame(transform), opacity), ...(item.focus ? { transformOrigin: focusPosition(item.focus) } : {}) }}>
            <MediaBox item={item} asset={asset} frame={frame} localFrame={localFrame} style={mediaStyle(item, localFrame)}>
              {(style) => <ScrubStill videoId={videoId} time={sourceFrameAt(item, localFrame) / FPS} style={style} />}
            </MediaBox>
          </div>
          {vignette ? <div style={vignette} /> : null}
        </div>,
      );
    }

    if (item.kind === "image") {
      const src = asset ? browserAssetUrl(asset) : null;
      if (!src) return null;
      const { transform, opacity } = animatedAt(item, localFrame);
      const inset = transform.scale < 1;
      const vignette = vignetteStyle(item.effects, inset ? 1 : opacity);
      return placed(
        item,
        <div key={item.id} style={{ position: "absolute", inset: 0 }}>
          <div style={{ ...layerStyle(transform, opacity), overflow: "hidden", ...(item.focus ? { transformOrigin: focusPosition(item.focus) } : {}) }}>
            <MediaBox item={item} asset={asset} frame={frame} localFrame={localFrame} style={mediaStyle(item, localFrame)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {(style) => <img src={src} alt="" draggable={false} style={style} />}
            </MediaBox>
            {vignette && inset ? <div style={vignette} /> : null}
          </div>
          {vignette && !inset ? <div style={vignette} /> : null}
        </div>,
      );
    }

    if (item.kind === "text") return <TextAtFrame key={item.id} item={item} frame={localFrame} />;

    return null;
  };
  const drawn = (shownItems: TimelineItem[]) =>
    shownItems.map((item) => (
      <TransitionFrameBox
        key={item.id}
        transitionIn={item.transitionIn}
        transitionOut={item.transitionOut}
        durationInFrames={item.durationInFrames}
        frame={previewFrame - item.from}
        blend={item.kind === "video" || item.kind === "image" ? item.blend : undefined}
      >
        {layerOf(item)}
      </TransitionFrameBox>
    ));

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 overflow-hidden bg-[#0C1222]" style={timeline.finish?.background ? { background: timeline.finish.background } : undefined} aria-hidden>
      {/* Laid out at the size of the finished frame and scaled down, so text and blur match the render. */}
      <div style={{ position: "absolute", left: 0, top: 0, ...frame, transformOrigin: "0 0", transform: `scale(${scale ?? 0})` }}>
        {drawn(items.filter((item) => item.kind !== "text"))}
        <FinishLayers finish={timeline.finish} format={timeline.format} frame={previewFrame} />
        {drawn(items.filter((item) => item.kind === "text"))}
      </div>
    </div>
  );
}
