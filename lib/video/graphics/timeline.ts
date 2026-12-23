import type { SceneItem, Timeline } from "@/lib/editor/schema";
import type { VideoFormat } from "../schema";
import { FPS } from "../schema";
import { graphicText } from "./graphic";
import type { PlannedScene } from "./rules";

/** The edit for a motion-graphics video: one designed scene after another, over the voice. */
export const buildGraphicsTimeline = (input: {
  jobId: string;
  format: VideoFormat;
  scenes: readonly PlannedScene[];
  seconds: number;
}): Timeline => {
  const frames = Math.max(1, Math.round(input.seconds * FPS));
  const items = input.scenes.map(
    (scene, index): SceneItem => ({
      id: `graphic-${index}`,
      kind: "scene",
      from: scene.from,
      durationInFrames: scene.frames,
      transitionIn: null,
      transitionOut: null,
      scene: {
        type: "text",
        headline: graphicText(scene.graphic).slice(0, 80) || `Scene ${index + 1}`,
        narration: scene.say,
        factIds: [],
        quote: null,
        durationSec: Math.min(12, Math.max(2, Number((scene.frames / FPS).toFixed(2)))),
      },
      facts: [],
      quotes: [],
      trimStart: 0,
      graphic: scene.graphic,
    }),
  );
  const track = { muted: false, hidden: false, locked: false };
  return {
    version: 1,
    format: input.format,
    tracks: [
      { id: "graphics", kind: "visual", name: "Graphics", ...track, items },
      { id: "text", kind: "text", name: "Text", ...track, items: [] },
      {
        id: "voice",
        kind: "audio",
        name: "Voice",
        ...track,
        items: [
          {
            id: "voice-item",
            kind: "audio",
            role: "voice",
            assetId: "voice",
            from: 0,
            durationInFrames: frames,
            transitionIn: null,
            transitionOut: null,
            trimStart: 0,
            volume: 1,
            fadeIn: 0,
            fadeOut: 0,
          },
        ],
      },
    ],
    assets: [
      { id: "voice", kind: "audio", source: { type: "voice", videoId: input.jobId }, name: "Voice", durationInFrames: frames, width: null, height: null },
    ],
  };
};
