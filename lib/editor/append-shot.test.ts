import assert from "node:assert/strict";
import test from "node:test";
import { appendAtMainTrackEnd, lastShownSource, mainTrackEnd, shotEndLine } from "./append-shot";
import { emptyTimeline, type Asset, type Timeline, type VideoItem } from "./schema";

const asset = (id: string, durationInFrames: number | null = 300): Asset => ({
  id,
  kind: "video",
  source: { type: "video", videoId: "00000000-0000-4000-8000-000000000001" },
  name: id,
  durationInFrames,
  width: 1080,
  height: 1920,
});

const clip = (id: string, assetId: string, from: number, durationInFrames: number, trimStart = 0): VideoItem => ({
  kind: "video",
  id,
  from,
  durationInFrames,
  transitionIn: null,
  transitionOut: null,
  assetId,
  trimStart,
  volume: 1,
  transform: { x: 0, y: 0, scale: 1, rotation: 0, fit: "cover" },
  opacity: 1,
});

const withClips = (assets: Asset[], items: VideoItem[]): Timeline => {
  const timeline = emptyTimeline("9:16");
  return {
    ...timeline,
    assets,
    tracks: timeline.tracks.map((track, index) => (index === 0 ? { ...track, items } : track)),
  };
};

test("the main track ends on its latest clip, whatever order the clips were added in", () => {
  const timeline = withClips([asset("a"), asset("b")], [clip("late", "b", 300, 60), clip("early", "a", 0, 300)]);
  assert.deepEqual(mainTrackEnd(timeline)?.end, 360);
  assert.equal(mainTrackEnd(timeline)?.item.id, "late");
  assert.equal(mainTrackEnd(emptyTimeline()), null, "an empty track has no end");
});

test("a new shot starts on the frame the last clip is cut on, inside its own file", () => {
  const trimmed = withClips([asset("a", 300)], [clip("c", "a", 0, 120, 30)]);
  assert.deepEqual(
    { atSec: lastShownSource(trimmed)?.atSec, toFileEnd: lastShownSource(trimmed)?.toFileEnd },
    { atSec: 5, toFileEnd: false },
    "trimmed 1s in and shown for 4s: it stops 5s into the file",
  );
  const whole = withClips([asset("a", 300)], [clip("c", "a", 0, 300)]);
  assert.equal(lastShownSource(whole)?.toFileEnd, true, "shown to the end: the file's own last frame");
  assert.equal(lastShownSource(emptyTimeline()), null);
});

test("a new shot is placed right after the main track's last clip, gaps and trims included", () => {
  const timeline = withClips([asset("a")], [clip("c", "a", 45, 120, 30)]);
  const { timeline: next, itemId } = appendAtMainTrackEnd(timeline, asset("shot", 150));
  const added = next.tracks[0]!.items.find((item) => item.id === itemId)!;
  assert.equal(added.from, 165);
  assert.equal(added.durationInFrames, 150);
  assert.ok(next.assets.some((entry) => entry.id === "shot"));
  const first = appendAtMainTrackEnd(emptyTimeline(), asset("shot", 90));
  assert.equal(first.timeline.tracks[0]!.items[0]!.from, 0, "an empty project starts at the beginning");
});

test("a planned shot's END line is what its last frame shows", () => {
  const shot = "SCENE: A home office.\nFIRST FRAME: Orel at the desk.\nACTION: He stands.\nEND: Orel stands by the shelf, one finger raised.\nCAMERA: Medium shot.";
  assert.equal(shotEndLine(shot), "Orel stands by the shelf, one finger raised.");
  assert.equal(shotEndLine("ACTION: waves"), "", "a shot with no END line");
});
