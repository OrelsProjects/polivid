import assert from "node:assert/strict";
import test from "node:test";
import { clipFraction, estimatedFraction, filmingProgress, readClipReport, type ProgressClip } from "./clip-progress";

const NOW = new Date("2027-01-01T12:00:00Z").getTime();

const clip = (fields: Partial<ProgressClip> = {}): ProgressClip => ({
  sceneIdx: 0,
  status: "in_progress",
  startedAt: new Date(NOW - 60_000),
  progressPct: null,
  stage: null,
  ...fields,
});

test("a poll reply gives the step and a whole percent, and nothing it didn't send", () => {
  assert.deepEqual(readClipReport({ status_detail: "generating", progress: 42.7 }), { stage: "generating", progressPct: 42 });
  assert.deepEqual(readClipReport({ status_detail: "queued_at_provider" }), { stage: "queued_at_provider" });
  assert.deepEqual(readClipReport({}), {});
  assert.deepEqual(readClipReport({ status_detail: "something_new", progress: "42" }), {});
  assert.deepEqual(readClipReport({ progress: 0 }), {});
  assert.deepEqual(readClipReport({ progress: 140 }), { progressPct: 100 });
});

test("the estimate follows the clock, always grows, and never reaches done", () => {
  assert.equal(estimatedFraction(0, 100), 0);
  assert.equal(estimatedFraction(50, 100), 0.5);
  assert.equal(estimatedFraction(50, 0), 0);
  let last = 0;
  for (let seconds = 1; seconds <= 1000; seconds += 1) {
    const next = estimatedFraction(seconds, 100);
    assert.ok(next >= last, `went back at ${seconds}s`);
    last = next;
  }
  assert.equal(last, 0.95);
});

test("the model's own percent wins over the estimate", () => {
  assert.equal(clipFraction(clip({ progressPct: 20 }), 70, NOW), 0.2);
  assert.ok(clipFraction(clip(), 70, NOW) > 0.8);
  assert.equal(clipFraction(clip({ progressPct: 100 }), 70, NOW), 0.97);
  assert.equal(clipFraction(clip({ stage: "finalizing", progressPct: 80 }), 70, NOW), 0.97);
});

test("with no percent and too little history the bar stays where it was", () => {
  assert.equal(filmingProgress(39, [clip()], 1, null, NOW), 39);
  assert.equal(filmingProgress(39, [clip({ startedAt: null })], 1, 120, NOW), 39);
  assert.equal(filmingProgress(39, [], 1, 120, NOW), 39);
});

test("one clip fills the filming part of the bar", () => {
  assert.equal(filmingProgress(39, [clip()], 1, 120, NOW), 63);
  assert.equal(filmingProgress(39, [clip({ progressPct: 10 })], 1, 120, NOW), 45);
  assert.equal(filmingProgress(39, [clip({ stage: "finalizing" })], 1, 120, NOW), 84);
});

test("finished clips count whole, open ones by how far along they are, and the bar never drops below the last saved point", () => {
  const clips = [
    clip({ sceneIdx: 0, status: "completed" }),
    clip({ sceneIdx: 1, progressPct: 50 }),
    clip({ sceneIdx: 2, progressPct: 50 }),
    clip({ sceneIdx: 3, status: "failed", progressPct: 90 }),
  ];
  assert.equal(filmingProgress(40, clips, 4, null, NOW), 63);
  assert.equal(filmingProgress(70, clips, 4, null, NOW), 70);
});
