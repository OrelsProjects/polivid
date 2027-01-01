"use client";

import { AudioLines, Pause, Play, Scissors, SkipBack } from "lucide-react";
import { addTrack, canSeparateSound, separateSound, splitItem } from "@/lib/editor/operations";
import { findItem, timelineDurationInFrames } from "@/lib/editor/schema";
import { formatClock } from "@/lib/editor/timecode";
import { useEditorActions, useEditorPlayback, useEditorSelection, useEditorTimeline } from "../editor-provider";
import { ZoomControl } from "./zoom-control";

export function TimelineTransport() {
  const timeline = useEditorTimeline();
  const selection = useEditorSelection();
  const { playheadFrame, isPlaying } = useEditorPlayback();
  const actions = useEditorActions();
  const durationInFrames = timelineDurationInFrames(timeline);
  const selected = selection ? findItem(timeline, selection.itemId) : null;
  const canSplit =
    !!selected &&
    playheadFrame > selected.item.from &&
    playheadFrame < selected.item.from + selected.item.durationInFrames;

  const canSeparate = !!selected && canSeparateSound(timeline, selected.item.id);

  const handleSeparate = () => {
    if (!selected) return;
    const separated = separateSound(timeline, selected.item.id);
    actions.applyTimeline(separated.timeline);
    const sound = findItem(separated.timeline, separated.soundId);
    if (sound) actions.select({ trackId: sound.track.id, itemId: sound.item.id });
  };

  const handlePlay = () => {
    if (playheadFrame >= durationInFrames) actions.setPlayhead(0);
    actions.setPlaying(!isPlaying);
  };

  return (
    <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-card px-2">
      <button
        type="button"
        aria-label="Split clip at playhead"
        disabled={!canSplit}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground/50"
        onClick={() => {
          if (!selected) return;
          actions.applyTimeline(splitItem(timeline, selected.item.id, playheadFrame));
        }}
      >
        <Scissors className="size-3.5" aria-hidden />
        Split
      </button>
      <button
        type="button"
        aria-label="Separate sound from video"
        title="Put this clip's sound on its own track, to move and trim it apart from the picture"
        disabled={!canSeparate}
        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground/50"
        onClick={handleSeparate}
      >
        <AudioLines className="size-3.5" aria-hidden />
        Separate sound
      </button>
      <button
        type="button"
        className="inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => actions.applyTimeline(addTrack(timeline, "visual"))}
      >
        + Video
      </button>
      <button
        type="button"
        className="inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => actions.applyTimeline(addTrack(timeline, "text"))}
      >
        + Text
      </button>
      <button
        type="button"
        className="inline-flex h-8 items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={() => actions.applyTimeline(addTrack(timeline, "audio"))}
      >
        + Audio
      </button>

      <div className="flex flex-1 items-center justify-center gap-2">
        <button
          type="button"
          aria-label="Go to start"
          className="inline-flex size-8 items-center justify-center rounded-md text-foreground hover:bg-muted"
          onClick={() => {
            actions.setPlaying(false);
            actions.setPlayhead(0);
          }}
        >
          <SkipBack className="size-4" />
        </button>
        <button
          type="button"
          aria-label={isPlaying ? "Pause" : "Play"}
          className="inline-flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/80"
          onClick={handlePlay}
        >
          {isPlaying ? <Pause className="size-3.5 fill-current" /> : <Play className="size-3.5 fill-current" />}
        </button>
        <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
          {formatClock(playheadFrame)}
          <span className="text-muted-foreground/50"> / {formatClock(durationInFrames)}</span>
        </span>
      </div>

      <ZoomControl />
    </div>
  );
}
