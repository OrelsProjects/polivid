import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { assetById, type Timeline } from "@/lib/editor/schema";
import { FPS } from "@/lib/video/schema";
import { AudioLayer, ImageLayer, SceneLayer, TextLayer, VideoLayer } from "./item-layers";
import { FinishOverlay } from "./finish-overlay";
import { ItemTransition } from "./item-transition";
import { useTimelineFonts } from "./use-fonts";

/** How long before a clip or a sound starts the preview gets its player ready. */
const PREMOUNT_FRAMES = FPS;

export interface TimelineCompositionProps {
  timeline: Timeline;
  assetUrls: Record<string, string>;
  /** Draws on a see-through background, for a layer laid over a video afterwards. */
  transparent?: boolean;
  /** Words for the corner of single frames, by frame number, when they are drawn to be looked at. Never in a finished video. */
  labels?: Record<string, string>;
}

export function TimelineComposition({ timeline, assetUrls, transparent = false, labels }: TimelineCompositionProps) {
  useTimelineFonts(
    timeline.tracks.flatMap((track) =>
      track.items.flatMap((item) =>
        item.kind === "text"
          ? [item.style.fontFamily]
          : item.kind === "scene" && item.graphic
            ? [item.graphic.theme.display, item.graphic.theme.body]
            : item.kind === "scene" && item.sketch
              ? ["Permanent Marker", "Lexend"]
              : [],
      ),
    ),
  );
  const draw = (tracks: Timeline["tracks"]) =>
    tracks.map((track) => {
        if (track.hidden) return null;
        return track.items.map((item) => {
          const asset = "assetId" in item ? assetById(timeline, item.assetId) : null;
          const src = asset ? (assetUrls[asset.id] ?? null) : null;
          return (
            <Sequence
              key={item.id}
              from={item.from}
              durationInFrames={item.durationInFrames}
              name={item.kind}
              // Ready ahead, or the preview misses the start of a sound that comes in mid-shot and stalls at cuts. Exports ignore it.
              premountFor={item.kind === "audio" || item.kind === "video" ? PREMOUNT_FRAMES : undefined}
            >
              <ItemTransition
                transitionIn={item.transitionIn}
                transitionOut={item.transitionOut}
                durationInFrames={item.durationInFrames}
                blend={item.kind === "video" || item.kind === "image" ? item.blend : undefined}
              >
                {item.kind === "video" && <VideoLayer item={item} asset={asset} src={src} muted={track.muted} />}
                {item.kind === "image" && <ImageLayer item={item} asset={asset} src={src} />}
                {item.kind === "scene" && <SceneLayer item={item} />}
                {item.kind === "text" && <TextLayer item={item} />}
                {item.kind === "audio" && <AudioLayer item={item} src={src} muted={track.muted} />}
              </ItemTransition>
            </Sequence>
          );
        });
      });
  // Grain and bars go over the picture and under the words, as in a finished film.
  const firstWords = timeline.tracks.findIndex((track) => track.kind === "text");
  const split = firstWords < 0 ? timeline.tracks.length : Math.max(firstWords, timeline.tracks.findLastIndex((track) => track.kind === "visual") + 1);
  return (
    <AbsoluteFill style={{ background: transparent ? "transparent" : (timeline.finish?.background ?? "#0C1222") }}>
      {draw(timeline.tracks.slice(0, split))}
      <FinishOverlay finish={timeline.finish} format={timeline.format} />
      {draw(timeline.tracks.slice(split))}
      {labels ? <FrameLabel labels={labels} /> : null}
    </AbsoluteFill>
  );
}

function FrameLabel({ labels }: { labels: Record<string, string> }) {
  const text = labels[useCurrentFrame()];
  if (!text) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "flex-start" }}>
      <div style={{ background: "#000", color: "#FFE600", fontFamily: "monospace", fontWeight: 700, fontSize: "5.2vmax", padding: "0.8vmax 1.6vmax" }}>{text}</div>
    </AbsoluteFill>
  );
}
