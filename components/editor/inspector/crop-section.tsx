"use client";

import { sourceFrameAt } from "@/lib/editor/clip-time";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { browserAssetUrl } from "@/lib/editor/asset-url";
import {
  CROP_RATIOS,
  cropSlope,
  cropToRatio,
  moveCrop,
  resizeCrop,
  tidyCrop,
  type CropHandle,
  type CropRatio,
  type Size,
} from "@/lib/editor/crop";
import { patchItem } from "@/lib/editor/operations";
import { assetById, type Crop, type ImageItem, type Timeline, type TimelineItem, type VideoItem } from "@/lib/editor/schema";
import { FPS } from "@/lib/video/schema";
import { cn } from "@/lib/utils";
import { useEditorActions, useGetEditorPlayback } from "../editor-provider";
import { useGesture, useShowClip } from "./effect-slider";

const CORNERS: { id: CropHandle; className: string }[] = [
  { id: "nw", className: "-top-1.5 -left-1.5 cursor-nwse-resize" },
  { id: "ne", className: "-top-1.5 -right-1.5 cursor-nesw-resize" },
  { id: "sw", className: "-bottom-1.5 -left-1.5 cursor-nesw-resize" },
  { id: "se", className: "-right-1.5 -bottom-1.5 cursor-nwse-resize" },
];

const EDGES: { id: CropHandle; className: string }[] = [
  { id: "n", className: "-top-1 left-1/2 h-2 w-6 -translate-x-1/2 cursor-ns-resize" },
  { id: "s", className: "-bottom-1 left-1/2 h-2 w-6 -translate-x-1/2 cursor-ns-resize" },
  { id: "w", className: "top-1/2 -left-1 h-6 w-2 -translate-y-1/2 cursor-ew-resize" },
  { id: "e", className: "top-1/2 -right-1 h-6 w-2 -translate-y-1/2 cursor-ew-resize" },
];

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The selected clip's whole picture, with a box over the part that's kept. */
export function CropSection({ item, timeline }: { item: VideoItem | ImageItem; timeline: Timeline }) {
  const actions = useEditorActions();
  const getPlayback = useGetEditorPlayback();
  const gesture = useGesture();
  const showClip = useShowClip(item);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(Boolean(item.crop));
  const [media, setMedia] = useState<Size | null>(null);
  const [ratio, setRatio] = useState<CropRatio | null>(null);
  const asset = assetById(timeline, item.assetId);
  const src = asset ? browserAssetUrl(asset) : "";
  const crop = item.crop ?? { x: 0, y: 0, w: 100, h: 100 };

  /** Saved with the media's real size, which the crop is drawn by. */
  const withPatch = (patch: Partial<VideoItem | ImageItem>) => {
    const patched = patchItem(timeline, item.id, patch as Partial<TimelineItem>);
    if (!media || !asset || (asset.width === media.width && asset.height === media.height)) return patched;
    return { ...patched, assets: patched.assets.map((entry) => (entry.id === asset.id ? { ...entry, ...media } : entry)) };
  };
  const withCrop = (next: Crop | undefined) => withPatch({ crop: next ? tidyCrop(next) : undefined });

  const handleDrag = (event: React.PointerEvent<HTMLElement>, handle: CropHandle | "move") => {
    const area = box.current?.getBoundingClientRect();
    if (!area) return;
    event.preventDefault();
    event.stopPropagation();
    const node = event.currentTarget;
    node.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY };
    const slope = ratio && media ? cropSlope(ratio, media) : undefined;
    const handleMove = (move: PointerEvent) => {
      const dx = ((move.clientX - start.x) / area.width) * 100;
      const dy = ((move.clientY - start.y) / area.height) * 100;
      gesture.change(withCrop(handle === "move" ? moveCrop(crop, dx, dy) : resizeCrop(crop, handle, dx, dy, slope)));
    };
    const handleUp = () => {
      node.removeEventListener("pointermove", handleMove);
      node.removeEventListener("pointerup", handleUp);
      node.removeEventListener("pointercancel", handleUp);
      gesture.end();
    };
    node.addEventListener("pointermove", handleMove);
    node.addEventListener("pointerup", handleUp);
    node.addEventListener("pointercancel", handleUp);
  };

  const handleKey = (event: React.KeyboardEvent) => {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    // Left and right would also move the clip on the timeline.
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = arrow;
    const slope = ratio && media ? cropSlope(ratio, media) : undefined;
    actions.applyTimeline(withCrop(event.shiftKey ? resizeCrop(crop, "se", dx, dy, slope) : moveCrop(crop, dx, dy)));
  };

  const pickRatio = (next: CropRatio | null) => {
    setRatio(next);
    if (next && media) actions.applyTimeline(withCrop(cropToRatio(next, media)));
  };

  const handleClass = "absolute z-10 touch-none rounded-sm border border-black/40 bg-white";

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-3" onClickCapture={showClip} onPointerDownCapture={showClip}>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">Crop</h3>
        <div className="flex gap-1">
          {item.crop ? (
            <Button type="button" size="xs" variant="ghost" onClick={() => { setRatio(null); actions.applyTimeline(withCrop(undefined)); }}>
              Reset
            </Button>
          ) : null}
          <Button type="button" size="xs" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide" : "Crop"}
          </Button>
        </div>
      </div>
      {open && src ? (
        <>
          <div className="flex justify-center rounded-xl bg-black p-3">
            <div ref={box} className="relative w-fit select-none">
              {item.kind === "video" ? (
                <video
                  key={src}
                  src={src}
                  muted
                  playsInline
                  preload="auto"
                  className="block max-h-72 max-w-full"
                  onLoadedMetadata={(event) => {
                    const video = event.currentTarget;
                    setMedia({ width: video.videoWidth, height: video.videoHeight });
                    // The frame under the playhead, or the clip's first one when the playhead is elsewhere.
                    const local = getPlayback().playheadFrame - item.from;
                    video.currentTime = sourceFrameAt(item, local >= 0 && local < item.durationInFrames ? local : 0) / FPS + 0.01;
                  }}
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={src}
                  alt=""
                  draggable={false}
                  className="block max-h-72 max-w-full"
                  onLoad={(event) => setMedia({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                />
              )}
              {media ? (
                <div className="absolute inset-0 overflow-hidden" aria-hidden>
                  <div
                    className="absolute"
                    style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.w}%`, height: `${crop.h}%`, boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.6)" }}
                  />
                </div>
              ) : null}
              {media ? (
                <div
                  role="group"
                  tabIndex={0}
                  aria-label="Part to keep. Arrow keys move it, Shift with the arrow keys resizes it."
                  className="absolute cursor-move touch-none border-2 border-white outline-none focus-visible:border-primary"
                  style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.w}%`, height: `${crop.h}%` }}
                  onPointerDown={(event) => handleDrag(event, "move")}
                  onKeyDown={handleKey}
                >
                  {CORNERS.map((corner) => (
                    <span key={corner.id} className={cn(handleClass, "size-3", corner.className)} onPointerDown={(event) => handleDrag(event, corner.id)} />
                  ))}
                  {ratio
                    ? null
                    : EDGES.map((edge) => (
                        <span key={edge.id} className={cn(handleClass, edge.className)} onPointerDown={(event) => handleDrag(event, edge.id)} />
                      ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Crop shape">
            {[null, ...CROP_RATIOS].map((option) => (
              <Button
                key={option ?? "free"}
                type="button"
                size="xs"
                variant={ratio === option ? "default" : "ghost"}
                aria-pressed={ratio === option}
                disabled={!media}
                onClick={() => pickRatio(option)}
              >
                {option ?? "Free"}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="How it fits the frame">
            {(["cover", "contain"] as const).map((fit) => (
              <Button
                key={fit}
                type="button"
                size="xs"
                variant={item.transform.fit === fit ? "default" : "ghost"}
                aria-pressed={item.transform.fit === fit}
                onClick={() => actions.applyTimeline(withPatch({ transform: { ...item.transform, fit } }))}
              >
                {fit === "cover" ? "Fill the frame" : "Show all of it"}
              </Button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
