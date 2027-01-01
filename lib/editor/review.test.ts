import assert from "node:assert/strict";
import test from "node:test";
import { findBeats } from "./beats";
import { checkEdit } from "./check";
import { framesToReview, readShotChanges, readStretches, soundsBetween } from "./review";
import { addAsset, addItem, createVideoItem } from "./operations";
import { emptyTimeline, type Asset } from "./schema";

const file = (id: string): Asset => ({ id, kind: "video", source: { type: "upload", key: `uploads/u/${id}` }, name: id, durationInFrames: 300, width: 1080, height: 1920 });

const two = (gap: number) => {
  let timeline = emptyTimeline("9:16");
  for (const [index, id] of ["a", "b"].entries()) {
    timeline = addItem(addAsset(timeline, file(id)), { ...createVideoItem(file(id), index * (60 + gap)), durationInFrames: 60 });
  }
  return timeline;
};

test("a review shows the last frame before each cut and the first one after it", () => {
  const frames = framesToReview(two(0), { frames: 8 }).map((entry) => entry.frame);
  assert.ok(frames.includes(59) && frames.includes(60));
  assert.ok(frames.length <= 8);
  assert.deepEqual(frames, [...frames].sort((a, b) => a - b));
});

test("the check finds an empty stretch, and passes a clean cut", () => {
  assert.deepEqual(checkEdit(two(0)).issues.filter((issue) => issue.severity === "error"), []);
  const holed = checkEdit(two(30));
  assert.ok(holed.issues.some((issue) => issue.severity !== "tip" && issue.atSec === 2), JSON.stringify(holed.issues));
});

test("ffmpeg's notes are read into stretches of silence, sound and shot changes", () => {
  const log = "[silencedetect] silence_start: 1.5\n[silencedetect] silence_end: 2.25 | silence_duration: 0.75\n[silencedetect] silence_start: 9";
  const quiet = readStretches(log, "silence", 10);
  assert.deepEqual(quiet.map(({ startSec, endSec }) => [startSec, endSec]), [[1.5, 2.25], [9, 10]]);
  assert.deepEqual(soundsBetween(quiet, 10).map(({ startSec, endSec }) => [startSec, endSec]), [[0, 1.5], [2.25, 9]]);
  assert.deepEqual(readShotChanges("n:0 pts:1 pts_time:2.5 x\nn:1 pts:2 pts_time:4.04 x"), [2.5, 4.04]);
});

test("the tempo of a click track is found, and noise-free silence has none", () => {
  const rate = 11025;
  const samples = new Float32Array(rate * 20);
  for (let beat = 0; beat < 40; beat += 1) {
    const at = Math.round(beat * 0.5 * rate);
    for (let index = 0; index < 400 && at + index < samples.length; index += 1) samples[at + index] = Math.sin(index * 0.5) * Math.exp(-index / 80);
  }
  const reading = findBeats(samples, rate);
  assert.ok(reading && Math.abs(reading.bpm - 120) < 1.5, `${reading?.bpm}`);
  assert.equal(findBeats(new Float32Array(rate * 10), rate), null);
});
