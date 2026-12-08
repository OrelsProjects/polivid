import assert from "node:assert/strict";
import test from "node:test";
import type { TimedWord } from "@/lib/video/captions";
import { beatsFromWords } from "@/lib/video/layout/beats";
import { enforcePlan } from "@/lib/video/layout/rules";
import { layoutStyleById } from "@/lib/video/layout/styles";
import { buildLayoutTimeline } from "@/lib/video/layout/timeline";
import { overlayFilter, overlayPlan } from "./overlay";

const SCRIPT = "The sixth Note can feel productive. After five Notes, each extra one brings few subscribers. Save it for tomorrow. Comment NOTES and I'll send you the article.";
const words: TimedWord[] = SCRIPT.split(/\s+/).map((text, index) => ({ text, start: index * 0.35, end: index * 0.35 + 0.3 }));
const total = words.at(-1)!.end + 0.4;

const timelineFor = (id: string, withTake = true) => {
  const style = layoutStyleById(id)!;
  const beats = beatsFromWords(words, { ...style.beatSeconds, total, sentences: id === "punch-in" });
  const plans = enforcePlan({ style, beats, suggested: [], media: [], script: SCRIPT });
  return buildLayoutTimeline({
    format: "9:16",
    style,
    source: { videoId: "source-video", seconds: total },
    take: withTake ? { focus: { x: 50, y: 35 } } : undefined,
    beats,
    plans,
    media: beats.map(() => null),
    captions: true,
  });
};

test("a sketch over the speaker draws only its cards and captions, over the video as it is", () => {
  const timeline = timelineFor("sketch-explainer");
  const plan = overlayPlan(timeline);
  assert.ok(plan);
  assert.equal(plan.videoId, "source-video");
  assert.deepEqual(plan.focus, { x: 50, y: 35 });
  const kinds = new Set(plan.overlay.tracks.flatMap((track) => track.items.map((item) => item.kind)));
  assert.ok(!kinds.has("video") && !kinds.has("audio"), "the video and its sound come from the file, not the drawing");
  assert.ok(kinds.has("scene") && kinds.has("text"));
  assert.ok(!plan.overlay.assets.some((asset) => asset.id === "take" || asset.id === "voice"));
});

test("a layout that reframes the speaker, or has no speaker, is drawn in full", () => {
  // Punch-in cuts to a close-up, which the file alone can't show.
  assert.equal(overlayPlan(timelineFor("punch-in")), null);
  // A sketch over a voice alone has no video under it.
  assert.equal(overlayPlan(timelineFor("sketch-explainer", false)), null);
});

test("a gap in the video, or a sound that isn't the video's own, needs the full render", () => {
  const timeline = timelineFor("sketch-explainer");
  const avatar = timeline.tracks.find((track) => track.id === "avatar")!;
  const gapped = { ...timeline, tracks: timeline.tracks.map((track) => (track === avatar ? { ...track, items: track.items.slice(1) } : track)) };
  assert.equal(overlayPlan(gapped), null);
  const louder = {
    ...timeline,
    tracks: timeline.tracks.map((track) => (track.kind === "audio" ? { ...track, items: track.items.map((item) => ({ ...item, volume: 0.5 })) } : track)),
  };
  assert.equal(overlayPlan(louder), null);
});

test("the video is framed on its focus and the drawn layer can end early", () => {
  const filter = overlayFilter({ width: 1080, height: 1920, fps: 30, focus: { x: 50, y: 35 } });
  assert.match(filter, /crop=1080:1920:\(iw-ow\)\*0\.5:\(ih-oh\)\*0\.35/);
  assert.match(filter, /eof_action=pass/);
});
