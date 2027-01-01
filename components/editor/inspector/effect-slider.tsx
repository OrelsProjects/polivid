"use client";

import { useRef } from "react";
import type { Timeline, TimelineItem } from "@/lib/editor/schema";
import { useEditorActions, useGetEditorPlayback } from "../editor-provider";

/** Moves the playhead onto a clip that isn't on the preview, so a change to it can be seen. */
export const useShowClip = (item: TimelineItem) => {
  const actions = useEditorActions();
  const getPlayback = useGetEditorPlayback();
  return () => {
    const { playheadFrame, isPlaying } = getPlayback();
    if (isPlaying || (playheadFrame >= item.from && playheadFrame < item.from + item.durationInFrames)) return;
    actions.setPlayhead(item.from);
  };
};

/** Shows each step of a drag on the preview, and keeps the whole drag as one step of undo. */
export const useGesture = () => {
  const actions = useEditorActions();
  const active = useRef(false);
  return {
    change: (timeline: Timeline) => {
      if (!active.current) {
        active.current = true;
        actions.beginGesture();
      }
      actions.updateTimeline(timeline);
    },
    end: () => {
      if (!active.current) return;
      active.current = false;
      actions.endGesture();
    },
  };
};

export function EffectSlider({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: number;
  min: -100 | 0;
  onChange: (value: number) => Timeline;
}) {
  const gesture = useGesture();
  return (
    <label className="grid grid-cols-[5.5rem_1fr_2.25rem] items-center gap-2 text-xs">
      {label}
      <input
        type="range"
        min={min}
        max={100}
        step={1}
        value={value}
        aria-label={label}
        className="accent-primary"
        onChange={(event) => gesture.change(onChange(Number(event.target.value)))}
        onPointerUp={gesture.end}
        onKeyUp={gesture.end}
        onBlur={gesture.end}
      />
      <span className="text-right tabular-nums text-muted-foreground">{value}</span>
    </label>
  );
}
