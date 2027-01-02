"use client";

import { Player, type PlayerRef } from "@remotion/player";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { PreviewPlaying } from "@/components/editor/composition/steady-src";
import { TimelineComposition } from "@/components/editor/composition/timeline-composition";
import { assetUrlMap, browserAssetUrl } from "@/lib/editor/asset-url";
import { createClipStore } from "@/lib/editor/clip-store";
import { timelineDurationInFrames, type Timeline } from "@/lib/editor/schema";
import { FPS, dimensionsFor } from "@/lib/video/schema";
import { prefetchScrubFrames } from "@/lib/editor/scrub-preview";
import { loadWaveform } from "@/lib/editor/waveform-preview";
import { useEditorActions, useEditorPlayback, useEditorSelection, useEditorTimeline } from "./editor-provider";
import { ScrubOverlay } from "./scrub-overlay";
import { TransformOverlay } from "./transform-overlay";

/** The player throws past this many. Separated clip sounds, music and effects add up, and each loads a second early. */
const MAX_SOUNDS_AT_ONCE = 24;

/** The addresses of the edit's videos, each once, in the order they are reached. */
const clipUrls = (timeline: Timeline) => {
  const used = timeline.tracks
    .filter((track) => !track.hidden)
    .flatMap((track) => track.items)
    .filter((item) => item.kind === "video")
    .sort((a, b) => a.from - b.from)
    .map((item) => item.assetId);
  const assets = new Map(timeline.assets.map((asset) => [asset.id, asset]));
  return [...new Set(used)].flatMap((id) => {
    const asset = assets.get(id);
    return (asset && browserAssetUrl(asset)) || [];
  });
};

const NOTHING_READY: ReadonlyMap<string, string> = new Map();

/** Downloads the edit's videos ahead of time, and says which are in the browser already. */
const usePreloadedClips = (timeline: Timeline) => {
  const [store] = useState(createClipStore);
  useEffect(() => store.close, [store]);
  useEffect(() => store.want(clipUrls(timeline)), [store, timeline]);
  return useSyncExternalStore(store.subscribe, store.ready, () => NOTHING_READY);
};

const PlayingProvider = ({ children }: { children: ReactNode }) => (
  <PreviewPlaying value={useEditorPlayback().isPlaying}>{children}</PreviewPlaying>
);

const PreviewStage = ({ playerRef }: { playerRef: RefObject<PlayerRef | null> }) => {
  const timeline = useEditorTimeline();
  const selection = useEditorSelection();
  const { width, height } = dimensionsFor(timeline.format);
  const durationInFrames = timelineDurationInFrames(timeline);
  const preloaded = usePreloadedClips(timeline);
  const inputProps = useMemo(() => {
    const nearest = (url: string) => preloaded.get(url) ?? url;
    return { timeline, assetUrls: assetUrlMap(timeline, (asset) => nearest(browserAssetUrl(asset))) };
  }, [preloaded, timeline]);

  useEffect(() => {
    for (const asset of timeline.assets) {
      if (asset.kind === "video" && asset.source.type === "video") {
        void prefetchScrubFrames(asset.source.videoId);
        void loadWaveform(asset.source.videoId);
      }
    }
  }, [timeline]);

  return (
    <div className="relative flex min-h-0 w-full flex-1 items-center justify-center p-3 [container-type:size]">
      <div
        className="relative overflow-hidden rounded-lg bg-black shadow-sm"
        style={{
          aspectRatio: `${width} / ${height}`,
          width: `min(100cqw, 100cqh * ${width / height})`,
        }}
      >
        <PlayingProvider>
          <Player
            ref={playerRef}
            component={TimelineComposition}
            inputProps={inputProps}
            durationInFrames={durationInFrames}
            fps={FPS}
            compositionWidth={width}
            compositionHeight={height}
            style={{ width: "100%", height: "100%" }}
            controls={false}
            initiallyMuted={false}
            clickToPlay={false}
            numberOfSharedAudioTags={MAX_SOUNDS_AT_ONCE}
          />
        </PlayingProvider>
        <ScrubOverlay />
        {selection && <TransformOverlay />}
      </div>
    </div>
  );
};

const usePreviewSync = (playerRef: RefObject<PlayerRef | null>) => {
  const { playheadFrame, isPlaying } = useEditorPlayback();
  const actions = useEditorActions();
  const playingRef = useRef(isPlaying);
  const playheadRef = useRef(playheadFrame);
  playingRef.current = isPlaying;
  playheadRef.current = playheadFrame;

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying) {
      if (player.getCurrentFrame() !== playheadRef.current) player.seekTo(playheadRef.current);
      player.unmute();
      player.play();
      return;
    }
    player.pause();
  }, [isPlaying, playerRef]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || isPlaying) return;
    player.seekTo(playheadFrame);
  }, [isPlaying, playheadFrame, playerRef]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const handleFrame = ({ detail }: { detail: { frame: number } }) => {
      if (!playingRef.current) return;
      actions.setPlayhead(detail.frame);
    };
    const handleEnded = () => actions.setPlaying(false);
    player.addEventListener("frameupdate", handleFrame);
    player.addEventListener("ended", handleEnded);
    return () => {
      player.removeEventListener("frameupdate", handleFrame);
      player.removeEventListener("ended", handleEnded);
    };
  }, [actions, playerRef]);
};

export function PreviewPlayer() {
  const playerRef = useRef<PlayerRef>(null);
  usePreviewSync(playerRef);
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PreviewStage playerRef={playerRef} />
    </div>
  );
}
