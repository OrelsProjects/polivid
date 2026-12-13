import assert from "node:assert/strict";
import test from "node:test";
import {
  faceSimilarity,
  judgeClip,
  parseMeanVolume,
  parseSceneTimes,
  parseSilences,
  silenceThreshold,
  stillPauses,
  type ClipMeasurements,
  type FaceFrame,
} from "./quality";
import { twinClipReport, twinStatusFor } from "./types";

const STEP = 0.2;

const frames = (seconds: number, change: (frame: FaceFrame) => FaceFrame = (frame) => frame) =>
  Array.from({ length: Math.round(seconds / STEP) }, (_, index) =>
    change({
      t: Math.round(index * STEP * 1000) / 1000,
      faces: 1,
      motion: 1,
      box: [0.3, 0.25, 0.4, 0.22],
      score: 0.92,
      others: 0,
      light: [140, 130],
      mouthDiff: 6,
    }),
  );

const good = (change?: Partial<ClipMeasurements>): ClipMeasurements => ({
  width: 1080,
  height: 1920,
  fps: 30,
  durationSec: 20,
  hdr: null,
  hasAudio: true,
  cuts: [],
  silences: [
    { start: 3, end: 3.5 },
    { start: 7.1, end: 7.6 },
    { start: 12, end: 12.4 },
    { start: 16, end: 16.6 },
  ],
  frames: frames(20),
  ...change,
});

test("a clean 1080p take passes with a full score and its pauses", () => {
  const check = judgeClip(good());
  assert.equal(check.status, "passed");
  assert.equal(check.score, 100);
  assert.deepEqual(check.problems, []);
  assert.deepEqual(check.fixes, []);
  assert.deepEqual(check.pauses, [3.25, 7.35, 12.2, 16.3]);
  assert.equal(check.usableStart, 0.5);
  assert.equal(check.usableEnd, 19.5);
  assert.equal(check.faceRatio, 1);
  assert.ok(check.face && Math.abs(check.face.cx - 0.5) < 0.001);
});

test("HDR is turned down with a way to fix it", () => {
  const check = judgeClip(good({ hdr: "arib-std-b67" }));
  assert.equal(check.status, "rejected");
  assert.match(check.problems[0].message, /HLG/);
  assert.match(check.problems[0].message, /SDR/);
});

test("under 1080p is turned down", () => {
  const check = judgeClip(good({ width: 720, height: 1280 }));
  assert.equal(check.status, "rejected");
  assert.match(check.problems[0].message, /720×1280/);
  // 4K landscape is fine.
  assert.equal(judgeClip(good({ width: 3840, height: 2160 })).status, "passed");
});

test("a face missing from more than 5% of frames is turned down and says where", () => {
  const check = judgeClip(good({ frames: frames(20, (frame) => (frame.t >= 4 && frame.t < 6 ? { ...frame, faces: 0, box: undefined } : frame)) }));
  assert.equal(check.status, "rejected");
  assert.match(check.problems[0].message, /visible in 89%/);
  assert.match(check.problems[0].message, /0:04–0:06/);
});

test("a second person and a cut are turned down", () => {
  const crowd = judgeClip(good({ frames: frames(20, (frame) => (frame.t >= 8 && frame.t < 9 ? { ...frame, others: 1 } : frame)) }));
  assert.equal(crowd.status, "rejected");
  assert.match(crowd.problems[0].message, /Someone else.*0:08/);
  const cut = judgeClip(good({ cuts: [7.03] }));
  assert.equal(cut.status, "rejected");
  assert.match(cut.problems[0].message, /cut at 0:07/);
  // The camera starting in the first half second is not a cut in the take.
  assert.equal(judgeClip(good({ cuts: [0.1, 19.8] })).status, "passed");
});

test("a covered mouth and side lighting are fixes with times, not rejections", () => {
  const check = judgeClip(
    good({
      frames: frames(20, (frame) => ({
        ...frame,
        light: [150, 60],
        mouthDiff: frame.t >= 12 && frame.t < 13 ? 60 : 6,
      })),
    }),
  );
  assert.equal(check.status, "passed");
  assert.ok(check.fixes.some((fix) => /covers your mouth at 0:12/.test(fix.message) && fix.at === 12));
  assert.ok(check.fixes.some((fix) => /Side lighting/.test(fix.message)));
  assert.equal(check.score, 75);
});

test("a silence during a gesture is not a pause to join at", () => {
  const moving = frames(20, (frame) => (frame.t >= 7 && frame.t <= 7.8 ? { ...frame, motion: 5 } : frame));
  const pauses = stillPauses(good().silences, moving, 0.5, 19.5);
  assert.deepEqual(pauses, [3.25, 12.2, 16.3]);
});

test("ffmpeg logs are read", () => {
  const log = [
    "[silencedetect @ 0x1] silence_start: 2.98",
    "[silencedetect @ 0x1] silence_end: 3.51 | silence_duration: 0.53",
    "[silencedetect @ 0x1] silence_start: 19.2",
  ].join("\n");
  assert.deepEqual(parseSilences(log, 20), [
    { start: 2.98, end: 3.51 },
    { start: 19.2, end: 20 },
  ]);
  assert.deepEqual(parseSceneTimes("[Parsed_showinfo_2 @ 0x] n:   0 pts:  211 pts_time:7.033 duration"), [7.033]);
  assert.equal(parseMeanVolume("[Parsed_volumedetect_0 @ 0x] mean_volume: -24.3 dB"), -24.3);
  assert.equal(silenceThreshold(-24.3), -34);
  assert.equal(silenceThreshold(-70), -55);
  assert.equal(silenceThreshold(null), -40);
});

test("face similarity is a cosine", () => {
  assert.equal(faceSimilarity([1, 0], [1, 0]), 1);
  assert.equal(faceSimilarity([1, 0], [0, 1]), 0);
  assert.equal(faceSimilarity(undefined, [1]), 0);
});

test("the report hides the embedding", () => {
  const stored = { ...judgeClip(good()), embedding: [0.1, 0.2] };
  const report = twinClipReport(stored) as unknown as Record<string, unknown>;
  assert.equal("embedding" in report, false);
  assert.equal(report.status, "passed");
});

test("Twin Video unlocks only after a passing clip and a verified statement", () => {
  const passed = { ...judgeClip(good()), matchesOwner: true };
  assert.equal(twinStatusFor({ verifiedAt: null, consentState: null, consentNote: null, clips: [] }).blocker, "Add a video of yourself to unlock Twin Video.");
  const unverified = twinStatusFor({ verifiedAt: null, consentState: null, consentNote: null, clips: [{ check: passed }] });
  assert.equal(unverified.ready, false);
  assert.match(unverified.blocker ?? "", /statement/);
  const ready = twinStatusFor({ verifiedAt: new Date(), consentState: "verified", consentNote: null, clips: [{ check: passed }] });
  assert.equal(ready.ready, true);
  assert.equal(ready.usableClips, 1);
  assert.equal(ready.usableSeconds, 19);
  // A clip of someone else on a verified character is not used.
  const other = { ...passed, matchesOwner: false };
  const mismatched = twinStatusFor({ verifiedAt: new Date(), consentState: "verified", consentNote: null, clips: [{ check: other }] });
  assert.equal(mismatched.ready, false);
});

test("a jump cut moves the face, and is caught even when the picture barely changes", () => {
  const jumped = frames(20, (frame) => (frame.t >= 9 ? { ...frame, box: [0.05, 0.1, 0.4, 0.22] } : frame));
  const check = judgeClip(good({ frames: jumped }));
  assert.equal(check.status, "rejected");
  assert.match(check.problems[0].message, /cut at 0:09/);
});
