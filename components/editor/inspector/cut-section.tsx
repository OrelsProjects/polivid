"use client";

import { useState } from "react";
import { OPTION_FILMS } from "@/components/demos/films/options";
import { TOPIC_FILMS } from "@/components/demos/films/topics";
import { Button } from "@/components/ui/button";
import { endOf, makeCut, type CutKind } from "@/lib/editor/cuts";
import { DIRECTIONS, TRANSITION_TYPES, type Direction, type Timeline, type TimelineItem, type TransitionType } from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import { FPS } from "@/lib/video/schema";
import { useEditorActions } from "../editor-provider";
import { DemoChoices, DemoPreview } from "./demo-choices";
import { DIRECTION_NAMES } from "./transition-picker";

const LENGTHS = [0.25, 0.5, 0.75, 1, 1.5, 2];
const SOUND_CUTS = [
  { kind: "straight", name: "Straight cut", topic: "hard-cut" },
  { kind: "j", name: "J-cut", topic: "j-cut" },
  { kind: "l", name: "L-cut", topic: "l-cut" },
] as const;

/** How this clip and the one after it join. */
export function CutSection({ item, next, timeline }: { item: TimelineItem; next: TimelineItem; timeline: Timeline }) {
  const actions = useEditorActions();
  const [seconds, setSeconds] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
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
        <div className="flex flex-col gap-2">
          <DemoPreview film={TOPIC_FILMS[over ?? "j-cut"]!} playing={over !== null} sounds />
          <div className="grid grid-cols-3 gap-2" onPointerLeave={() => setOver(null)}>
            {SOUND_CUTS.map(({ kind, name, topic }) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant="outline"
                onPointerEnter={() => setOver(topic)}
                onFocus={() => setOver(topic)}
                onBlur={() => setOver(null)}
                onClick={() => cut(kind)}
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
      )}
      <DemoChoices
        label="Transition"
        none={null}
        options={sounds ? [{ id: "fade" as TransitionType, name: "Crossfade" }] : TRANSITION_TYPES.map((id) => ({ id, name: TRANSITIONS[id].name }))}
        value={joined?.type}
        filmOf={(id) => (sounds ? TOPIC_FILMS["fades-at-joins"] : OPTION_FILMS[`transition-${id}`])}
        onPick={(type) => type && cut(type)}
      />
      {joined && TRANSITIONS[joined.type].direction ? (
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Direction">
          <span className="mr-1 text-xs font-medium text-muted-foreground">Moves</span>
          {DIRECTIONS.map((direction) => {
            const on = (joined.direction ?? TRANSITIONS[joined.type].direction) === direction;
            return (
              <Button
                key={direction}
                type="button"
                size="xs"
                variant={on ? "default" : "ghost"}
                aria-pressed={on}
                onClick={() => cut(joined.type, { direction })}
              >
                {DIRECTION_NAMES[direction]}
              </Button>
            );
          })}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Length">
        <span className="mr-1 text-xs font-medium text-muted-foreground">Length</span>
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
