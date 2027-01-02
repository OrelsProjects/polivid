"use client";

import { useState } from "react";
import { Snowflake, Undo2 } from "lucide-react";
import { OPTION_FILMS } from "@/components/demos/films/options";
import { Button } from "@/components/ui/button";
import { clipSpeeds } from "@/lib/editor/clip-time";
import { endOf, freezeFrame, setClipSpeed, type CutResult } from "@/lib/editor/cuts";
import type { Timeline, VideoItem } from "@/lib/editor/schema";
import { FPS } from "@/lib/video/schema";
import { useEditorActions, useGetEditorPlayback } from "../editor-provider";
import { DemoPreview } from "./demo-choices";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4];
const RAMPS = [
  { id: "slow-down", name: "Slow down", speed: 2, speedTo: 0.5 },
  { id: "speed-up", name: "Speed up", speed: 0.5, speedTo: 2 },
] as const;

/** Faster, slower, backwards, sliding from one speed to another, or stopped on a frame. */
export function SpeedSection({ item, timeline }: { item: VideoItem; timeline: Timeline }) {
  const actions = useEditorActions();
  const getPlayback = useGetEditorPlayback();
  const [over, setOver] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  const run = (change: () => CutResult) => {
    try {
      const made = change();
      actions.applyTimeline(made.timeline);
      setMessage(made.note ? { text: made.note, failed: false } : null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "That didn't work.", failed: true });
    }
  };

  if (item.freeze) {
    return <p className="border-t border-border pt-3 text-xs text-muted-foreground">This clip holds one frame. Drag its edge to hold it longer or shorter.</p>;
  }

  const { start, end } = clipSpeeds(item);
  const now = item.reverse ? "reverse" : start === end ? String(start) : (RAMPS.find(({ speed, speedTo }) => start === speed && end === speedTo)?.id ?? "1");
  const film = OPTION_FILMS[`speed-${over ?? now}`] ?? OPTION_FILMS["speed-1"]!;
  const shows = (id: string) => ({ onPointerEnter: () => setOver(id), onFocus: () => setOver(id), onPointerLeave: () => setOver(null), onBlur: () => setOver(null) });
  const freeze = () => {
    const { playheadFrame } = getPlayback();
    const inside = playheadFrame > item.from && playheadFrame < endOf(item);
    run(() => freezeFrame(timeline, item.id, inside ? playheadFrame : undefined, FPS));
  };

  return (
    <section className="flex flex-col gap-2 border-t border-border pt-3">
      <h3 className="text-xs font-semibold">Speed</h3>
      <DemoPreview film={film} playing={over !== null} />
      <div className="flex flex-wrap gap-1" role="group" aria-label="Speed">
        {SPEEDS.map((speed) => {
          const on = start === speed && end === speed;
          return (
            <Button key={speed} {...shows(String(speed))} type="button" size="xs" variant={on ? "default" : "ghost"} aria-pressed={on} onClick={() => run(() => setClipSpeed(timeline, item.id, { speed }))}>
              {speed}×
            </Button>
          );
        })}
        {RAMPS.map(({ id, name, speed, speedTo }) => {
          const on = start === speed && end === speedTo;
          return (
            <Button key={name} {...shows(id)} type="button" size="xs" variant={on ? "default" : "ghost"} aria-pressed={on} onClick={() => run(() => setClipSpeed(timeline, item.id, { speed, speedTo }))}>
              {name}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          {...shows("reverse")}
          type="button"
          size="sm"
          variant={item.reverse ? "default" : "outline"}
          aria-pressed={item.reverse === true}
          onClick={() => run(() => setClipSpeed(timeline, item.id, { reverse: !item.reverse }))}
        >
          <Undo2 data-icon="inline-start" />
          Play backwards
        </Button>
        <Button {...shows("freeze")} type="button" size="sm" variant="outline" title="Holds the frame under the playhead for a second, or the clip's last frame." onClick={freeze}>
          <Snowflake data-icon="inline-start" />
          Freeze frame
        </Button>
      </div>
      {message ? (
        <p role="status" className={message.failed ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
