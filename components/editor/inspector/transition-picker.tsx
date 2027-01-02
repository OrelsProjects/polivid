"use client";

import { OPTION_FILMS } from "@/components/demos/films/options";
import { patchItem } from "@/lib/editor/operations";
import { DIRECTIONS, TRANSITION_TYPES, type Direction, type Timeline, type TimelineItem, type Transition } from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import { FPS } from "@/lib/video/schema";
import { useEditorActions } from "../editor-provider";
import { Choices } from "./choices";
import { DemoChoices } from "./demo-choices";

export const DIRECTION_NAMES: Record<Direction, string> = { left: "Left", right: "Right", up: "Up", down: "Down" };

/** How one edge of a clip comes in or goes out, on its own. Joining two clips is the cut section's work. */
export function TransitionPicker({
  item,
  timeline,
  edge,
}: {
  item: TimelineItem;
  timeline: Timeline;
  edge: "transitionIn" | "transitionOut";
}) {
  const actions = useEditorActions();
  const current = item[edge];
  const set = (next: Transition | null) => actions.applyTimeline(patchItem(timeline, item.id, { [edge]: next }));

  return (
    <div className="flex flex-col gap-2">
      <DemoChoices
        folded
        label={edge === "transitionIn" ? "How it comes in" : "How it goes out"}
        filmOf={(id) => OPTION_FILMS[`transition-${id}`]}
        options={TRANSITION_TYPES.map((id) => ({ id, name: TRANSITIONS[id].name }))}
        value={current?.type}
        onPick={(type) => set(type ? { type, durationInFrames: Math.round(TRANSITIONS[type].seconds * FPS) } : null)}
      />
      {current && TRANSITIONS[current.type].direction ? (
        <Choices
          label="Moves"
          none="Usual way"
          options={DIRECTIONS.map((id) => ({ id, name: DIRECTION_NAMES[id] }))}
          value={current.direction}
          onPick={(direction) => set({ ...current, direction })}
        />
      ) : null}
    </div>
  );
}
