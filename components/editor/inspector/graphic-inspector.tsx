"use client";

import { patchItem } from "@/lib/editor/operations";
import type { SceneItem, Timeline } from "@/lib/editor/schema";
import {
  GRAPHIC_ARRIVALS, GRAPHIC_EFFECTS, GRAPHIC_IDLES, retextElement,
  type Graphic, type GraphicArrival, type GraphicEffect, type GraphicElement, type GraphicIdle,
} from "@/lib/video/graphics/graphic";
import { useEditorActions } from "../editor-provider";

/** Saved when the person leaves the field, so a half-typed word isn't drawn or added to the undo steps. */
function Field({ label, value, max, onSave }: { label: string; value: string; max: number; onSave: (next: string) => void }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
      {label}
      <input
        key={value}
        type="text"
        defaultValue={value}
        maxLength={max}
        className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        onBlur={(event) => {
          const next = event.target.value.trim();
          if (!next) event.target.value = value;
          else if (next !== value) onSave(next);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
        }}
      />
    </label>
  );
}

const ARRIVALS: Record<GraphicArrival, string> = {
  pop: "Pop", drop: "Drop", rise: "Rise", "from-left": "From the left", "from-right": "From the right", zoom: "Zoom", spin: "Spin", flip: "Flip",
};
const IDLES: Record<GraphicIdle, string> = { float: "Float", pulse: "Pulse", shake: "Shake", sway: "Sway", spin: "Spin" };
const EFFECTS: Record<GraphicEffect, string> = { confetti: "Confetti", sparks: "Sparks", flash: "Flash", shake: "Screen shake" };

function Choice<T extends string>({ label, none, value, options, names, onSave }: {
  label: string;
  none: string;
  value: T | undefined;
  options: readonly T[];
  names: Record<T, string>;
  onSave: (next: T | undefined) => void;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs">
      {label}
      <select
        value={value ?? ""}
        onChange={(event) => onSave(options.find((option) => option === event.target.value))}
        className="h-9 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">{none}</option>
        {options.map((option) => (
          <option key={option} value={option}>{names[option]}</option>
        ))}
      </select>
    </label>
  );
}

/** The words, figures and animations of a motion-graphics scene. Each keeps the moment it lands on. */
export function GraphicInspector({ item, graphic, timeline }: { item: SceneItem; graphic: Graphic; timeline: Timeline }) {
  const actions = useEditorActions();
  const saveScene = (next: Graphic) => actions.applyTimeline(patchItem(timeline, item.id, { graphic: next }));
  const save = (index: number, element: GraphicElement) =>
    saveScene({ ...graphic, elements: graphic.elements.map((entry, at) => (at === index ? element : entry)) });

  return (
    <div className="flex flex-col gap-3">
      {graphic.elements.map((element, index) => (
        <div key={index} className="flex flex-col gap-2">
          {element.words?.length ? (
            <Field
              label="Text"
              max={200}
              value={element.words.map((word) => word.text).join(" ")}
              onSave={(next) => save(index, retextElement(element, next))}
            />
          ) : null}
          {element.value !== undefined || element.label !== undefined ? (
            <div className="flex gap-2">
              {element.value !== undefined ? (
                <Field label="Figure" max={16} value={element.value} onSave={(value) => save(index, { ...element, value })} />
              ) : null}
              {element.label !== undefined ? (
                <Field label="Label" max={60} value={element.label} onSave={(label) => save(index, { ...element, label })} />
              ) : null}
            </div>
          ) : null}
          {(element.parts ?? []).map((part, at) => {
            const savePart = (patch: Partial<typeof part>) =>
              save(index, { ...element, parts: element.parts?.map((entry, place) => (place === at ? { ...entry, ...patch } : entry)) });
            return (
              <div key={at} className="flex gap-2">
                <Field label={`Item ${at + 1}`} max={60} value={part.label} onSave={(label) => savePart({ label })} />
                {part.value !== undefined ? (
                  <Field label="Figure" max={16} value={part.value} onSave={(value) => savePart({ value })} />
                ) : null}
              </div>
            );
          })}
          <div className="flex gap-2">
            <Choice label="Comes in" none="Usual" value={element.arrive} options={GRAPHIC_ARRIVALS} names={ARRIVALS} onSave={(arrive) => save(index, { ...element, arrive })} />
            <Choice
              label="Then"
              none="Stays put"
              value={element.idle}
              options={element.kind === "icon" ? GRAPHIC_IDLES : GRAPHIC_IDLES.filter((idle) => idle !== "spin")}
              names={IDLES}
              onSave={(idle) => save(index, { ...element, idle })}
            />
          </div>
        </div>
      ))}
      <Choice label="Scene effect" none="None" value={graphic.effect} options={GRAPHIC_EFFECTS} names={EFFECTS} onSave={(effect) => saveScene({ ...graphic, effect })} />
    </div>
  );
}
