import assert from "node:assert/strict";
import test from "node:test";
import { FPS } from "@/lib/video/schema";
import { beatGrid, duckMusic, fitToBeats, LETTERBOXES, punchIn, reorderShots, setFinish, setKeyframes, setLevels, setMarkers, splitScreen } from "./arrange";
import { animatedAt, levelAt } from "./animate";
import { sourceFrameAt, sourceSpan } from "./clip-time";
import { cutRanges, endOf, freezeFrame, insertTime, makeCut, rippleTrim, rollCut, setClipSpeed, slideClip, slipClip } from "./cuts";
import { addAsset, addItem, createAudioItem, createTextItem, createVideoItem } from "./operations";
import { emptyTimeline, findItem, timelineDurationInFrames, TimelineSchema, type Asset, type Timeline, type VideoItem } from "./schema";
import { TRANSITIONS, transitionFrame } from "./transitions";
import type { TransitionType } from "./schema";

const asset = (kind: Asset["kind"], id: string, seconds: number): Asset => ({
  id,
  kind,
  source: { type: "upload", key: `uploads/u/${id}` },
  name: id,
  durationInFrames: seconds * FPS,
  width: 1080,
  height: 1920,
});

/** Three clips of 4 s from the middle of 10 s files, so each has 3 s to spare at both ends. */
const film = () => {
  let timeline: Timeline = emptyTimeline("9:16");
  const ids: string[] = [];
  for (const [index, name] of ["a", "b", "c"].entries()) {
    const file = asset("video", name, 10);
    const clip = { ...createVideoItem(file, index * 120), trimStart: 90, durationInFrames: 120 };
    timeline = addItem(addAsset(timeline, file), clip);
    ids.push(clip.id);
  }
  return { timeline, a: ids[0]!, b: ids[1]!, c: ids[2]! };
};

const clip = (timeline: Timeline, id: string) => findItem(timeline, id)!.item as VideoItem;
const spans = (timeline: Timeline, ...ids: string[]) => ids.map((id) => [clip(timeline, id).from, endOf(clip(timeline, id))]);
const sound = (timeline: Timeline) => timeline.tracks.filter((track) => track.kind === "audio").flatMap((track) => track.items);
/** What an edit gives back has to be something the app can save. */
const valid = (timeline: Timeline) => assert.doesNotThrow(() => TimelineSchema.parse(timeline));

test("a ripple trim moves what follows, and a roll moves only the cut", () => {
  const { timeline, a, b, c } = film();
  assert.deepEqual(spans(rippleTrim(timeline, a, "end", -30).timeline, a, b, c), [[0, 90], [90, 210], [210, 330]]);
  const head = rippleTrim(timeline, b, "start", 30).timeline;
  assert.deepEqual(spans(head, a, b, c), [[0, 120], [120, 210], [210, 330]]);
  assert.equal(clip(head, b).trimStart, 120);
  const rolled = rollCut(timeline, a, b, 30).timeline;
  assert.deepEqual(spans(rolled, a, b, c), [[0, 150], [150, 240], [240, 360]]);
  assert.equal(clip(rolled, b).trimStart, 120);
});

test("a ripple trim keeps the overlap of a transition", () => {
  const { timeline, a, b, c } = film();
  const joined = makeCut(timeline, { firstId: a, secondId: b, kind: "fade", frames: 16 }).timeline;
  const trimmed = rippleTrim(joined, a, "end", -30).timeline;
  assert.equal(endOf(clip(trimmed, a)) - clip(trimmed, b).from, 16);
  assert.equal(clip(trimmed, c).from, 210);
});

test("a trim stops where the footage ends, and says so", () => {
  const { timeline, a } = film();
  const result = rippleTrim(timeline, a, "end", 900);
  assert.equal(clip(result.timeline, a).durationInFrames, 210);
  assert.match(result.note ?? "", /only go 3 s/);
});

test("a slip changes the moment shown, and a slide changes the neighbors", () => {
  const { timeline, a, b, c } = film();
  const slipped = slipClip(timeline, b, 30).timeline;
  assert.deepEqual(spans(slipped, a, b, c), spans(timeline, a, b, c));
  assert.equal(clip(slipped, b).trimStart, 120);
  const slid = slideClip(timeline, b, 30).timeline;
  assert.deepEqual(spans(slid, a, b, c), [[0, 150], [150, 270], [270, 360]]);
  assert.equal(clip(slid, b).trimStart, 90);
  assert.equal(clip(slid, c).trimStart, 120);
});

test("J and L cuts move the sound of one clip under the picture of the other", () => {
  const { timeline, a, b } = film();
  // With footage to spare the sounds stay and the picture's cut moves. Without, the clips overlap.
  const j = makeCut(timeline, { firstId: a, secondId: b, kind: "j", frames: 15 }).timeline;
  assert.equal(clip(j, b).from, 135);
  assert.ok(sound(j).some((item) => item.from === 120), "the second clip's sound starts early");
  const l = makeCut(timeline, { firstId: a, secondId: b, kind: "l", frames: 15 }).timeline;
  assert.equal(clip(l, b).from, 105);
  assert.ok(sound(l).some((item) => endOf(item) === 120), "the first clip's sound runs on");
  const tight = makeCut(timeline, { firstId: a, secondId: b, kind: "j", frames: 15, method: "overlap" }).timeline;
  assert.equal(clip(tight, b).from, 120);
  assert.ok(sound(tight).some((item) => item.from === 105));
  assert.equal(timelineDurationInFrames(tight), 345);
  valid(j);
  valid(l);
});

test("every transition joins two clips, and a straight cut takes it back", () => {
  for (const kind of Object.keys(TRANSITIONS) as TransitionType[]) {
    const { timeline, a, b } = film();
    const joined = makeCut(timeline, { firstId: a, secondId: b, kind }).timeline;
    valid(joined);
    assert.equal(clip(joined, b).transitionIn?.type, kind);
    if (TRANSITIONS[kind].joins === "overlap") assert.ok(endOf(clip(joined, a)) > clip(joined, b).from, `${kind} overlaps`);
    else assert.equal(endOf(clip(joined, a)), clip(joined, b).from, `${kind} meets at the cut`);
    const plain = makeCut(joined, { firstId: a, secondId: b, kind: "straight" }).timeline;
    assert.equal(clip(plain, b).transitionIn, null);
    assert.equal(endOf(clip(plain, a)), clip(plain, b).from);
  }
});

test("at the end of a transition the clip looks as it does without one", () => {
  for (const type of Object.keys(TRANSITIONS) as TransitionType[]) {
    const { style, overlay, smear } = transitionFrame({ type, durationInFrames: 15 }, 1, "in");
    assert.ok(style.opacity === undefined || Number(style.opacity) === 1, `${type} is solid`);
    assert.ok(!overlay || Number(overlay.opacity ?? 0) === 0, `${type} leaves nothing over the clip`);
    assert.ok(!smear || (Math.abs(smear.x) < 0.01 && Math.abs(smear.y) < 0.01), `${type} stops blurring`);
  }
});

test("cutting time out closes the gap, and music plays on and ends with the picture", () => {
  const { timeline, a, b, c } = film();
  const song = asset("audio", "song", 60);
  const scored = addItem(addAsset(timeline, song), { ...createAudioItem(song, 0), durationInFrames: 360, role: "music" });
  const cut = cutRanges(scored, [{ from: 30, to: 60 }, { from: 45, to: 90 }], { close: true }).timeline;
  assert.equal(timelineDurationInFrames(cut), 300);
  assert.deepEqual(spans(cut, a, b, c), [[0, 30], [60, 180], [180, 300]]);
  assert.deepEqual(sound(cut).map((item) => [item.from, endOf(item)]), [[0, 300]]);
  const open = cutRanges(scored, [{ from: 120, to: 240 }], { close: false }).timeline;
  assert.equal(findItem(open, b), null);
  assert.equal(clip(open, c).from, 240);
  assert.throws(() => cutRanges(scored, [{ from: 50, to: 50 }], { close: true }));
});

test("inserted time splits the clip that runs across it", () => {
  const { timeline, a, b } = film();
  const opened = insertTime(timeline, 60, 45);
  assert.equal(clip(opened, a).durationInFrames, 60);
  assert.equal(clip(opened, b).from, 165);
  assert.equal(timelineDurationInFrames(opened), 405);
});

test("speed changes the length, never which part of the file plays", () => {
  const { timeline, a, b } = film();
  const fast = setClipSpeed(timeline, a, { speed: 2 }).timeline;
  assert.equal(clip(fast, a).durationInFrames, 60);
  assert.equal(clip(fast, b).from, 60);
  const ramp = setClipSpeed(timeline, a, { speed: 1, speedTo: 0.5 }).timeline;
  assert.equal(clip(ramp, a).durationInFrames, 160);
  assert.ok(Math.abs(sourceSpan(clip(ramp, a)) - 120) < 1);
  const fitted = setClipSpeed(timeline, a, { fitTo: 80 }).timeline;
  assert.equal(clip(fitted, a).durationInFrames, 80);
  const back = clip(setClipSpeed(timeline, a, { speed: 1, reverse: true }).timeline, a);
  assert.equal(sourceFrameAt(back, 0), 209);
  assert.equal(sourceFrameAt(back, 119), 90);
  assert.throws(() => setClipSpeed(timeline, a, { speed: 20 }));
});

test("speed points make pieces that follow each other in the file with no jump", () => {
  const { timeline, a } = film();
  const result = setClipSpeed(timeline, a, { points: [{ at: 0, speed: 1 }, { at: 60, speed: 0.25 }, { at: 120, speed: 2 }] });
  const pieces = result.changedItemIds.map((id) => clip(result.timeline, id));
  assert.equal(pieces.length, 2);
  for (const [index, piece] of pieces.entries()) {
    const next = pieces[index + 1];
    if (!next) continue;
    assert.equal(endOf(piece), next.from);
    assert.ok(Math.abs(piece.trimStart + sourceSpan(piece) - next.trimStart) <= 1);
  }
  valid(result.timeline);
});

test("a freeze holds the frame that was on screen and hands back the three parts in order", () => {
  const { timeline, a, b } = film();
  const { timeline: next, changedItemIds } = freezeFrame(timeline, a, 60, 30);
  const [before, held, after] = changedItemIds.map((id) => clip(next, id));
  assert.equal(before!.id, a);
  assert.equal(held!.freeze, true);
  assert.equal(held!.trimStart, 150);
  assert.deepEqual([endOf(before!), held!.from, endOf(held!), after!.from], [60, 60, 90, 90]);
  assert.equal(after!.trimStart, 150);
  assert.equal(clip(next, b).from, 150);
  assert.equal(freezeFrame(timeline, a, undefined, 30).changedItemIds.length, 2);
});

test("keyframes move a clip between points and hold at the ends", () => {
  const { timeline, a } = film();
  const moved = clip(setKeyframes(timeline, a, [{ at: 0, scale: 1 }, { at: 60, scale: 2, ease: "linear" }]).timeline, a);
  assert.equal(animatedAt(moved, 0).transform.scale, 1);
  assert.equal(animatedAt(moved, 30).transform.scale, 1.5);
  assert.equal(animatedAt(moved, 100).transform.scale, 2);
  const punched = punchIn(timeline, a, { scale: 1.3, from: 30, to: 60, style: "cut" }).timeline;
  valid(punched);
});

test("split screens put clips in separate boxes at the same time", () => {
  const { timeline, a, b } = film();
  const { timeline: next } = splitScreen(timeline, { itemIds: [a, b], layout: "side-by-side" });
  const left = clip(next, a);
  const right = clip(next, b);
  assert.equal(left.from, right.from);
  assert.ok(left.region && right.region);
  assert.ok(left.region.x + left.region.w <= right.region.x + 0.01);
  assert.notEqual(findItem(next, a)!.track.id, findItem(next, b)!.track.id);
  valid(next);
});

test("volume lines are read between their points, and ducking dips the music under speech", () => {
  const { timeline, a } = film();
  const levelled = clip(setLevels(timeline, a, [{ at: 0, gain: 1 }, { at: 30, gain: 0 }]).timeline, a);
  assert.equal(levelAt(levelled.levels, 15), 0.5);
  assert.equal(levelAt(levelled.levels, 90), 0);
  const song = asset("audio", "song", 60);
  let scored = addItem(addAsset(timeline, song), { ...createAudioItem(song, 0), durationInFrames: 360, role: "music" as const });
  scored = addItem(scored, { ...createTextItem(120, "Hello there"), role: "caption" as const, durationInFrames: 60 });
  const ducked = sound(duckMusic(scored, { byDb: 9, attack: 8, release: 18 }).timeline)[0]!;
  const levels = ducked.kind === "audio" ? ducked.levels : undefined;
  assert.ok(levelAt(levels, 150) < 0.7, "down while the words are said");
  assert.equal(levelAt(levels, 20), 1);
  assert.equal(levelAt(levels, 330), 1);
});

test("fitting to beats lands every cut on one", () => {
  const { timeline, a, b, c } = film();
  const beats = beatGrid(100, 0, 400, 2);
  const fitted = fitToBeats(timeline, beats, 12).timeline;
  for (const id of [b, c]) assert.ok(beats.some((beat) => Math.abs(beat - clip(fitted, id).from) <= 1), `${clip(fitted, id).from} is on a beat`);
  assert.equal(clip(fitted, a).from, 0);
  const mixed = fitToBeats(makeCut(timeline, { firstId: a, secondId: b, kind: "fade", frames: 16 }).timeline, beats, 12).timeline;
  const middle = (endOf(clip(mixed, a)) + clip(mixed, b).from) / 2;
  assert.ok(beats.some((beat) => Math.abs(beat - middle) <= 1), `the middle of the dissolve, ${middle}, is on a beat`);
});

test("shots can be put in another order with no gaps", () => {
  const { timeline, a, b, c } = film();
  const next = reorderShots(timeline, [c, a, b]).timeline;
  assert.deepEqual(spans(next, c, a, b), [[0, 120], [120, 240], [240, 360]]);
});

test("markers and the finish are saved with the timeline, and can be cleared", () => {
  const { timeline } = film();
  const marked = setMarkers(timeline, { add: [{ at: 30, label: "Turn" }] }).timeline;
  assert.equal(marked.markers?.length, 1);
  assert.equal(setMarkers(marked, { clear: "all" }).timeline.markers?.length ?? 0, 0);
  const finished = setFinish(timeline, { letterbox: LETTERBOXES["2.39"], loudness: -14 }).timeline;
  assert.equal(finished.finish?.loudness, -14);
  valid(finished);
  assert.equal(setFinish(finished, { letterbox: null, loudness: null }).timeline.finish?.letterbox, undefined);
});
