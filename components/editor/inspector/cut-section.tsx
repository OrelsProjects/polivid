"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { endOf, makeCut, type CutKind } from "@/lib/editor/cuts";
import { DIRECTIONS, TRANSITION_TYPES, type Direction, type Timeline, type TimelineItem } from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import { FPS } from "@/lib/video/schema";
import { useEditorActions } from "../editor-provider";
import { DIRECTION_NAMES } from "./transition-picker";

const LENGTHS = [0.25, 0.5, 0.75, 1, 1.5, 2];
const SOUND_CUTS = [
  { kind: "straight", name: "Straight cut", hint: "Picture and sound change together." },
  { kind: "j", name: "J-cut", hint: "You hear the next clip before you see it." },
  { kind: "l", name: "L-cut", hint: "You still hear this clip after the picture changes." },
] as const;

/** How this clip and the one after it join. */
export function CutSection({ item, next, timeline }: { item: TimelineItem; next: TimelineItem; timeline: Timeline }) {
  const actions = useEditorActions();
  const [seconds, setSeconds] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const joined = item.transitionOut && next.transitionIn?.type === item.transitionOut.type ? item.transitionOut : null;
  const sounds = item.kind === "audio";

  const cut = (kind: CutKind, options: { direction?: Direction; length?: number | null } = {}) => {
    const length = options.length === undefined ? seconds : options.length;
    try {
      const made = makeCut(timeline, {
        firstId: item.id,
        secondId: next.id,
        kind,
        ...(length ? { frames: Math.round(length * FPS) } : {}),
        direction: options.direction,
      });
      actions.applyTimeline(made.timeline);
      actions.setPlayhead(Math.max(0, endOf(item) - FPS));
      setMessage(made.note ? { text: made.note, failed: false } : null);
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : "That cut didn't work.", failed: true });
    }
  };

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-3">
      <h3 className="text-xs font-semibold">{sounds ? "Into the next sound" : "Cut to the next clip"}</h3>
      {sounds ? null : (
        <div className="grid grid-cols-3 gap-2">
          {SOUND_CUTS.map(({ kind, name, hint }) => (
            <Button key={kind} type="button" size="sm" variant="outline" title={hint} onClick={() => cut(kind)}>
              {name}
            </Button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1" role="group" aria-label="Transition">
        <span className="text-[11px] font-medium text-muted-foreground">Transition</span>
        <div className="flex flex-wrap gap-1">
          {(sounds ? (["fade"] as const) : TRANSITION_TYPES).map((type) => (
            <Button
              key={type}
              type="button"
              size="xs"
              variant={joined?.type === type ? "default" : "ghost"}
              aria-pressed={joined?.type === type}
              onClick={() => cut(type)}
            >
              {sounds ? "Crossfade" : TRANSITIONS[type].name}
            </Button>
          ))}
        </div>
      </div>
      {joined && TRANSITIONS[joined.type].direction ? (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Direction">
          <span className="mr-1 text-[11px] font-medium text-muted-foreground">Moves</span>
          {DIRECTIONS.map((direction) => {
            const on = (joined.direction ?? TRANSITIONS[joined.type].direction) === direction;
            return (
              <Button key={direction} type="button" size="xs" variant={on ? "default" : "ghost"} aria-pressed={on} onClick={() => cut(joined.type, { direction })}>
                {DIRECTION_NAMES[direction]}
              </Button>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Length">
        <span className="mr-1 text-[11px] font-medium text-muted-foreground">Length</span>
        {[null, ...LENGTHS].map((length) => (
          <Button
            key={length ?? "usual"}
            type="button"
            size="xs"
            variant={seconds === length ? "default" : "ghost"}
            aria-pressed={seconds === length}
            onClick={() => {
              setSeconds(length);
              if (joined) cut(joined.type, { direction: joined.direction, length });
            }}
          >
            {length === null ? "Usual" : `${length} s`}
          </Button>
        ))}
      </div>
      {message ? (
        <p role="status" className={message.failed ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
