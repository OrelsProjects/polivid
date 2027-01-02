"use client";

import { OPTION_FILMS } from "@/components/demos/films/options";
import { LETTERBOXES, setFinish, type LetterboxName } from "@/lib/editor/arrange";
import { useEditorActions, useEditorTimeline } from "../editor-provider";
import { Choices } from "./choices";
import { EffectSlider } from "./effect-slider";

const BARS = (Object.keys(LETTERBOXES) as LetterboxName[]).map((id) => ({ id, name: id }));
const LOUDNESS = [
  { id: "-14", name: "Social (−14)" },
  { id: "-16", name: "Podcast (−16)" },
  { id: "-23", name: "TV (−23)" },
] as const;

/** Settings for the whole video: cinema bars, grain and the loudness of the export. */
export function FinishSection() {
  const timeline = useEditorTimeline();
  const actions = useEditorActions();
  const finish = timeline.finish ?? {};
  const set = (change: Parameters<typeof setFinish>[1]) => actions.applyTimeline(setFinish(timeline, change).timeline);

  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Whole video</h3>
      <Choices
        label="Cinema bars"
        filmOf={(id) => OPTION_FILMS[`bars-${id}`]}
        options={BARS}
        value={BARS.find(({ id }) => LETTERBOXES[id] === finish.letterbox)?.id}
        onPick={(name) => set({ letterbox: name ? LETTERBOXES[name] : null })}
      />
      <EffectSlider label="Film grain" min={0} value={finish.grain ?? 0} onChange={(grain) => setFinish(timeline, { grain: grain || null }).timeline} />
      <Choices
        label="Loudness of the export"
        none="As mixed"
        options={LOUDNESS}
        value={LOUDNESS.find(({ id }) => Number(id) === finish.loudness)?.id}
        onPick={(level) => set({ loudness: level ? Number(level) : null })}
      />
    </section>
  );
}
