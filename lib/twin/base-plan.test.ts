import assert from "node:assert/strict";
import test from "node:test";
import {
  BASE_PAD_SECONDS,
  clipFitsFormat,
  faceCrop,
  joinPoints,
  planBaseFootage,
  planSeconds,
  TwinPlanError,
  twinOutputSize,
  type BasePiece,
  type PlannerClip,
} from "./base-plan";
import { TWIN_CROSSFADE_SECONDS } from "./types";

const clip = (id: string, duration: number, pauses: number[]): PlannerClip => ({
  id,
  usableStart: 0.5,
  usableEnd: duration - 0.5,
  pauses,
});

const take = clip("take", 20, [2.1, 5.4, 8.8, 12.2, 15.9, 18.7]);

const pausesOf = (clips: readonly PlannerClip[], id: string) => clips.find((item) => item.id === id)!.pauses;

/** Every join and turn lands on a pause of the clip on each side. */
const assertJoinsOnPauses = (clips: readonly PlannerClip[], pieces: readonly BasePiece[]) => {
  for (const point of joinPoints(pieces)) {
    for (const side of [point.out, point.in]) {
      assert.ok(
        pausesOf(clips, side.clipId).some((pause) => Math.abs(pause - side.t) < 0.002),
        `${point.join} at ${side.clipId}@${side.t} is not on a pause`,
      );
    }
    if (point.join === "turn") {
      assert.equal(point.out.clipId, point.in.clipId);
      assert.ok(Math.abs(point.out.t - point.in.t) < 0.002, "a turn continues from the same frame");
    }
  }
};

const assertInsideClips = (clips: readonly PlannerClip[], pieces: readonly BasePiece[]) => {
  for (const piece of pieces) {
    const source = clips.find((item) => item.id === piece.clipId)!;
    assert.ok(piece.from >= source.usableStart - 1e-6 && piece.to <= source.usableEnd + 1e-6, "inside the usable range");
    assert.ok(piece.to > piece.from);
  }
};

test("a short script is one continuous stretch of one clip", () => {
  const plan = planBaseFootage({ clips: [take], seconds: 15, seed: 1 });
  assert.equal(plan.pieces.length, 1);
  assert.equal(plan.pieces[0].join, "none");
  assert.equal(plan.pieces[0].reverse, false);
  assert.ok(Math.abs(plan.seconds - (15 + BASE_PAD_SECONDS)) < 0.01);
  assertInsideClips([take], plan.pieces);
});

test("different seeds open the video at different moments", () => {
  const starts = new Set(Array.from({ length: 12 }, (_, seed) => planBaseFootage({ clips: [take], seconds: 8, seed }).pieces[0].from));
  assert.ok(starts.size >= 3, `only ${starts.size} different starts`);
  // The same seed plans the same footage, so a retried job films the same thing.
  assert.deepEqual(planBaseFootage({ clips: [take], seconds: 8, seed: 7 }), planBaseFootage({ clips: [take], seconds: 8, seed: 7 }));
});

test("a long script chains clips, joining only at pauses with a crossfade", () => {
  const clips = [take, clip("b", 18, [1.8, 6.2, 10.4, 14.9]), clip("c", 16, [3.3, 7.7, 12.6])];
  const plan = planBaseFootage({ clips, seconds: 40, seed: 3 });
  assert.ok(plan.pieces.length >= 3);
  assert.ok(plan.pieces.some((piece) => piece.join === "crossfade"));
  assert.ok(plan.pieces.every((piece) => !piece.reverse), "three clips are enough without playing backward");
  assertJoinsOnPauses(clips, plan.pieces);
  assertInsideClips(clips, plan.pieces);
  assert.ok(Math.abs(plan.seconds - (40 + BASE_PAD_SECONDS)) < 0.01);
});

test("a script longer than all the footage ping-pongs, turning on pauses", () => {
  const plan = planBaseFootage({ clips: [take], seconds: 60, seed: 5 });
  assert.ok(plan.pieces.some((piece) => piece.reverse), "plays backward");
  assert.ok(plan.pieces.some((piece) => piece.join === "turn"), "turns around");
  assertJoinsOnPauses([take], plan.pieces);
  assertInsideClips([take], plan.pieces);
  assert.ok(Math.abs(plan.seconds - (60 + BASE_PAD_SECONDS)) < 0.01);
  // Each turn is the next piece playing the same clip the other way.
  plan.pieces.forEach((piece, index) => {
    if (piece.join === "turn") assert.notEqual(piece.reverse, plan.pieces[index - 1].reverse);
  });
});

test("the planned seconds count each crossfade once", () => {
  const pieces: BasePiece[] = [
    { clipId: "a", from: 0.5, to: 5, reverse: false, join: "none" },
    { clipId: "b", from: 2, to: 6, reverse: false, join: "crossfade" },
    { clipId: "b", from: 3, to: 6, reverse: true, join: "turn" },
  ];
  assert.equal(planSeconds(pieces), 4.5 + 4 - TWIN_CROSSFADE_SECONDS + 3);
});

test("clips with no pauses can't be chained, and say why", () => {
  assert.throws(() => planBaseFootage({ clips: [clip("a", 10, []), clip("b", 10, [])], seconds: 30, seed: 1 }), TwinPlanError);
  // Still fine when one stretch is enough.
  assert.equal(planBaseFootage({ clips: [clip("a", 10, [])], seconds: 5, seed: 1 }).pieces.length, 1);
});

test("no clips is an error", () => {
  assert.throws(() => planBaseFootage({ clips: [], seconds: 5, seed: 1 }), TwinPlanError);
});

test("output sizes follow the tier", () => {
  assert.deepEqual(twinOutputSize("9:16", "pro"), { width: 1080, height: 1920 });
  assert.deepEqual(twinOutputSize("9:16", "low"), { width: 720, height: 1280 });
  assert.deepEqual(twinOutputSize("16:9", "ultra"), { width: 1920, height: 1080 });
  assert.deepEqual(twinOutputSize("1:1", "pro"), { width: 1080, height: 1080 });
});

test("the crop keeps the face in frame", () => {
  // A vertical 1080p clip is already 9:16.
  assert.deepEqual(faceCrop(1080, 1920, "9:16", { cx: 0.5, cy: 0.35, w: 0.4, h: 0.2 }), { x: 0, y: 0, width: 1080, height: 1920 });
  // Square from vertical: the face sits a little above the middle of the crop.
  const square = faceCrop(1080, 1920, "1:1", { cx: 0.5, cy: 0.35, w: 0.4, h: 0.2 });
  assert.equal(square.width, 1080);
  assert.equal(square.height, 1080);
  const faceY = 0.35 * 1920 - square.y;
  assert.ok(faceY > 0.3 * 1080 && faceY < 0.55 * 1080);
  // Vertical from a landscape 4K clip, face off to the right.
  const vertical = faceCrop(3840, 2160, "9:16", { cx: 0.7, cy: 0.4, w: 0.1, h: 0.2 });
  assert.ok(vertical.x + vertical.width <= 3840);
  assert.ok(Math.abs(vertical.x + vertical.width / 2 - 0.7 * 3840) < 4);
});

test("a vertical clip can't make a sharp landscape video", () => {
  assert.equal(clipFitsFormat(1080, 1920, "9:16", "pro"), true);
  assert.equal(clipFitsFormat(1080, 1920, "1:1", "pro"), true);
  assert.equal(clipFitsFormat(1080, 1920, "16:9", "pro"), false);
  assert.equal(clipFitsFormat(3840, 2160, "9:16", "pro"), true);
  assert.equal(clipFitsFormat(1920, 1080, "9:16", "pro"), false);
});
