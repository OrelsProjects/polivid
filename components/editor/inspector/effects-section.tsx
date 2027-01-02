"use client";

import { FlipHorizontal2 } from "lucide-react";
import { OPTION_FILMS } from "@/components/demos/films/options";
import { Button } from "@/components/ui/button";
import { LOOKS, MOVEMENT_NAMES, tidyEffects } from "@/lib/editor/effects";
import { patchItem } from "@/lib/editor/operations";
import {
  BLEND_MODES,
  IMAGE_MOTIONS,
  KEY_COLORS,
  LOOK_IDS,
  MOVEMENTS,
  type BlendMode,
  type Effects,
  type ImageItem,
  type ImageMotionKind,
  type KeyColor,
  type Timeline,
  type TimelineItem,
  type VideoItem,
} from "@/lib/editor/schema";
import { useEditorActions } from "../editor-provider";
import { Choices } from "./choices";
import { DemoChoices } from "./demo-choices";
import { EffectSlider, useShowClip } from "./effect-slider";

const SLIDERS = [
  { key: "brightness", label: "Brightness", min: -100 },
  { key: "contrast", label: "Contrast", min: -100 },
  { key: "saturation", label: "Saturation", min: -100 },
  { key: "warmth", label: "Warmth", min: -100 },
  { key: "tint", label: "Green to pink", min: -100 },
  { key: "shadows", label: "Shadows", min: -100 },
  { key: "highlights", label: "Highlights", min: -100 },
  { key: "fade", label: "Faded blacks", min: 0 },
  { key: "blur", label: "Blur", min: 0 },
  { key: "vignette", label: "Dark corners", min: 0 },
] as const;

const CAMERA: Record<ImageMotionKind, string> = {
  "zoom-in": "Zoom in",
  "zoom-out": "Zoom out",
  "pan-left": "Pan left",
  "pan-right": "Pan right",
  "pan-up": "Pan up",
  "pan-down": "Pan down",
};

const BLENDS: Record<BlendMode, string> = {
  screen: "Screen",
  multiply: "Multiply",
  overlay: "Overlay",
  "soft-light": "Soft light",
  lighten: "Lighten",
  darken: "Darken",
  add: "Add",
  difference: "Difference",
};
const KEYS: Record<KeyColor, string> = { green: "Green", blue: "Blue" };

const withEffects = (timeline: Timeline, item: VideoItem | ImageItem, patch: Partial<Effects>) =>
  patchItem(timeline, item.id, { effects: tidyEffects({ ...item.effects, ...patch }) } as Partial<TimelineItem>);

/** Looks, colour, mirror and movement for the selected clip. */
export function EffectsSection({ item, timeline }: { item: VideoItem | ImageItem; timeline: Timeline }) {
  const actions = useEditorActions();
  const showClip = useShowClip(item);
  const effects = item.effects ?? {};
  const apply = (patch: Partial<Effects>) => actions.applyTimeline(withEffects(timeline, item, patch));
  const others = timeline.tracks.some((track) => track.items.some((other) => other.id !== item.id && (other.kind === "video" || other.kind === "image")));

  // The bottom picture track has nothing below it to mix with.
  const overSomething = item.blend !== undefined || !timeline.tracks.find((track) => track.kind === "visual")?.items.some((other) => other.id === item.id);

  const applyToAll = () => {
    let next = timeline;
    for (const track of timeline.tracks) {
      if (track.locked) continue;
      for (const other of track.items) {
        if (other.kind === "video" || other.kind === "image") next = patchItem(next, other.id, { effects: item.effects } as Partial<TimelineItem>);
      }
    }
    actions.applyTimeline(next);
  };

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-3" onClickCapture={showClip} onPointerDownCapture={showClip}>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold">Effects</h3>
        {item.effects ? (
          <Button type="button" size="xs" variant="ghost" onClick={() => actions.applyTimeline(patchItem(timeline, item.id, { effects: undefined } as Partial<TimelineItem>))}>
            Clear
          </Button>
        ) : null}
      </div>
      <DemoChoices label="Look" filmOf={(id) => OPTION_FILMS[`look-${id}`]} options={LOOK_IDS.map((id) => ({ id, name: LOOKS[id].name }))} value={effects.look} onPick={(look) => apply({ look })} />
      <div className="flex flex-col gap-2">
        {SLIDERS.map(({ key, label, min }) => (
          <EffectSlider key={key} label={label} min={min} value={effects[key] ?? 0} onChange={(value) => withEffects(timeline, item, { [key]: value })} />
        ))}
      </div>
      <DemoChoices label="Movement" filmOf={(id) => OPTION_FILMS[`movement-${id}`]} options={MOVEMENTS.map((id) => ({ id, name: MOVEMENT_NAMES[id] }))} value={effects.movement} onPick={(movement) => apply({ movement })} />
      <DemoChoices
        label="Camera"
        filmOf={(id) => OPTION_FILMS[`camera-${id}`]}
        options={IMAGE_MOTIONS.map((id) => ({ id, name: CAMERA[id] }))}
        value={item.motion?.kind}
        onPick={(kind) =>
          actions.applyTimeline(
            patchItem(timeline, item.id, { motion: kind ? { kind, amount: item.motion?.amount ?? 0.12 } : undefined } as Partial<TimelineItem>),
          )
        }
      />
      <Choices
        label="Remove the screen behind"
        filmOf={(id) => OPTION_FILMS[`key-${id}`]}
        options={KEY_COLORS.map((id) => ({ id, name: KEYS[id] }))}
        value={effects.key}
        onPick={(key) => apply({ key, keyStrength: key ? effects.keyStrength : undefined })}
      />
      {effects.key ? (
        <EffectSlider label="How much" min={0} value={effects.keyStrength ?? 50} onChange={(value) => withEffects(timeline, item, { keyStrength: value })} />
      ) : null}
      {overSomething ? (
        <Choices
          label="Mix with the picture below"
          filmOf={(id) => OPTION_FILMS[`blend-${id}`]}
          none="Normal"
          options={BLEND_MODES.map((id) => ({ id, name: BLENDS[id] }))}
          value={item.blend}
          onPick={(blend) => actions.applyTimeline(patchItem(timeline, item.id, { blend } as Partial<TimelineItem>))}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={effects.mirror ? "default" : "outline"} aria-pressed={effects.mirror === true} onClick={() => apply({ mirror: !effects.mirror })}>
          <FlipHorizontal2 data-icon="inline-start" />
          Mirror
        </Button>
        {item.effects && others ? (
          <Button type="button" size="sm" variant="outline" onClick={applyToAll}>
            Use on every clip
          </Button>
        ) : null}
      </div>
    </section>
  );
}
