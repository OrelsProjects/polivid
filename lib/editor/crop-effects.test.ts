import assert from "node:assert/strict";
import test from "node:test";
import { EDIT_BUILDERS, EditInputError } from "@/lib/tools/handlers/edit-builders";
import { FPS } from "@/lib/video/schema";
import { addMediaEdit, cropEdit, effectsEdit, itemProps, splitEdit } from "./coach-edits";
import { cropPlacement, cropToRatio, cropViewBox, moveCrop, resizeCrop, tidyCrop } from "./crop";
import { effectStyle, LOOKS, tidyEffects, vignetteStyle } from "./effects";
import { addItem, createTextItem, createVideoItem } from "./operations";
import { overlayPlan } from "./overlay";
import { emptyTimeline, findItem, LOOK_IDS, MOVEMENTS, TimelineSchema, type Asset, type Timeline, type VideoItem } from "./schema";

const clip = (id: string, size: { width: number; height: number } | null = null): Asset => ({
  id,
  kind: "video",
  source: { type: "video", videoId: id },
  name: id,
  durationInFrames: 5 * FPS,
  width: size?.width ?? null,
  height: size?.height ?? null,
});

const withClip = (asset = clip("one")) => {
  const timeline = addItem({ ...emptyTimeline("9:16"), assets: [asset] }, createVideoItem(asset, 0));
  return { timeline, itemId: timeline.tracks[0]!.items[0]!.id };
};

const videoItem = (timeline: Timeline, id: string) => findItem(timeline, id)!.item as VideoItem;

test("a crop keeps the largest middle part of a shape", () => {
  assert.deepEqual(cropToRatio("1:1", { width: 1920, height: 1080 }), { x: 21.88, y: 0, w: 56.25, h: 100 });
  assert.deepEqual(cropToRatio("16:9", { width: 1920, height: 1080 }), { x: 0, y: 0, w: 100, h: 100 });
  assert.equal(tidyCrop({ x: 0, y: 0, w: 100, h: 100 }), undefined);
});

test("dragging a crop never leaves the picture, and a locked shape is kept", () => {
  assert.deepEqual(moveCrop({ x: 10, y: 10, w: 50, h: 50 }, 500, -500), { x: 50, y: 0, w: 50, h: 50 });
  assert.deepEqual(resizeCrop({ x: 20, y: 20, w: 40, h: 40 }, "nw", -90, 10), { x: 0, y: 30, w: 60, h: 30 });
  const locked = resizeCrop({ x: 20, y: 20, w: 20, h: 40 }, "se", 500, 500, 0.5);
  assert.deepEqual(locked, { x: 20, y: 20, w: 40, h: 80 });
  for (const handle of ["nw", "ne", "sw", "se"] as const) {
    const small = resizeCrop({ x: 20, y: 20, w: 20, h: 40 }, handle, handle.includes("w") ? 99 : -99, handle.includes("n") ? 99 : -99, 0.5);
    assert.ok(small.w >= 5 && small.h >= 5 && Math.abs(small.w / small.h - 0.5) < 1e-9);
  }
});

test("both ways of drawing a crop show the same part", () => {
  const crop = { x: 25, y: 10, w: 50, h: 40 };
  assert.equal(cropViewBox(crop), "inset(10% 25% 50% 25%)");
  const media = { width: 1000, height: 1000 };
  const box = { width: 500, height: 400 };
  // A 500 by 400 part in a 500 by 400 box: the media is drawn at its own size, moved up and left.
  const placed = cropPlacement({ crop, media, box, fit: "cover" });
  assert.deepEqual([placed.left, placed.top, placed.width, placed.height], ["-50%", "-25%", "200%", "250%"]);
});

test("agents crop by shape or by box, and undo it", () => {
  const { timeline, itemId } = withClip(clip("one", { width: 1920, height: 1080 }));
  const square = cropEdit(timeline, { itemId, ratio: "1:1" }).timeline;
  assert.deepEqual(videoItem(square, itemId).crop, { x: 21.88, y: 0, w: 56.25, h: 100 });
  const boxed = EDIT_BUILDERS.edit_crop({ itemId, x: 0, y: 50, width: 100, height: 50, fit: "contain" }).edit(timeline).timeline;
  assert.deepEqual(videoItem(boxed, itemId).crop, { x: 0, y: 50, w: 100, h: 50 });
  assert.equal(videoItem(boxed, itemId).transform.fit, "contain");
  assert.equal(videoItem(cropEdit(boxed, { itemId, reset: true }).timeline, itemId).crop, undefined);
  assert.throws(() => cropEdit(timeline, { itemId, rect: { x: 60, w: 60 } }), /past the edge/);
  assert.throws(() => EDIT_BUILDERS.edit_crop({ itemId }), EditInputError);
  assert.throws(() => EDIT_BUILDERS.edit_crop({ itemId, ratio: "1:1", x: 5 }), EditInputError);
});

test("a shape needs the file's size, and a size that was looked up is kept", () => {
  const { timeline, itemId } = withClip();
  assert.throws(() => cropEdit(timeline, { itemId, ratio: "1:1" }), /isn't known/);
  assert.throws(() => cropEdit(timeline, { itemId, rect: { h: 50 }, fit: "contain" }), /isn't known/);
  const cropped = EDIT_BUILDERS.edit_crop({ itemId, ratio: "1:1", mediaWidth: 720, mediaHeight: 1280 }).edit(timeline).timeline;
  assert.deepEqual(videoItem(cropped, itemId).crop, { x: 0, y: 21.88, w: 100, h: 56.25 });
  assert.equal(cropped.assets[0]!.width, 720);
});

test("effects change one at a time, reach every clip, and store nothing once cleared", () => {
  const { timeline, itemId } = withClip();
  const split = splitEdit(timeline, { itemId, atSec: 2 }).timeline;
  const toned = effectsEdit(split, { effects: { look: "vintage", blur: 20 } });
  assert.equal(toned.changedItemIds.length, 2);
  const brighter = effectsEdit(toned.timeline, { itemIds: [itemId], effects: { brightness: 30, blur: 0 } }).timeline;
  assert.deepEqual(videoItem(brighter, itemId).effects, { look: "vintage", brightness: 30 });
  const plain = effectsEdit(brighter, { itemIds: [itemId], effects: { look: "none", brightness: 0 } }).timeline;
  assert.equal(videoItem(plain, itemId).effects, undefined);
  assert.equal(videoItem(effectsEdit(toned.timeline, { reset: true, effects: {} }).timeline, itemId).effects, undefined);
  assert.throws(() => EDIT_BUILDERS.edit_set_effects({}), EditInputError);
  const title = createTextItem(0, "Hi");
  assert.throws(() => effectsEdit(addItem(timeline, title), { itemIds: [title.id], effects: { blur: 5 } }), /Only video and picture/);
});

test("crop and effects are saved with the timeline and shown to agents", () => {
  const { timeline, itemId } = withClip();
  const edited = effectsEdit(cropEdit(timeline, { itemId, rect: { h: 50 } }).timeline, { effects: { look: "bw", movement: "shake" } }).timeline;
  const saved = TimelineSchema.parse(JSON.parse(JSON.stringify(edited)));
  const props = itemProps(videoItem(saved, itemId));
  assert.deepEqual(props.crop, { x: 0, y: 0, w: 100, h: 50 });
  assert.deepEqual(props.effects, { look: "bw", movement: "shake" });
});

test("every look and movement draws something, and none draws nothing", () => {
  assert.equal(effectStyle(undefined, 0), null);
  assert.equal(vignetteStyle({ blur: 5 }), null);
  assert.equal(tidyEffects({ blur: 0, mirror: false }), undefined);
  for (const look of LOOK_IDS) assert.equal(effectStyle({ look }, 0)?.filter, LOOKS[look].filter);
  for (const movement of MOVEMENTS) {
    const frames = new Set(Array.from({ length: 30 }, (_, frame) => JSON.stringify(effectStyle({ movement }, frame))));
    assert.ok(frames.size > 1, movement);
  }
  assert.equal(effectStyle({ mirror: true }, 0)?.transform, "scaleX(-1)");
});

test("a cropped or treated video isn't laid down untouched by the fast export", () => {
  const { timeline, itemId } = withClip();
  assert.ok(overlayPlan(timeline));
  assert.equal(overlayPlan(cropEdit(timeline, { itemId, rect: { h: 50 } }).timeline), null);
  assert.equal(overlayPlan(effectsEdit(timeline, { effects: { look: "bw" } }).timeline), null);
});

test("another video joins the end, or covers the video on a layer under the titles", () => {
  const { timeline } = withClip();
  const end = addMediaEdit(timeline, clip("two"), { placement: "end" });
  assert.equal(videoItem(end.timeline, end.changedItemIds[0]!).from, 5 * FPS);
  assert.equal(findItem(end.timeline, end.changedItemIds[0]!)!.track.id, timeline.tracks[0]!.id);

  const over = addMediaEdit(end.timeline, clip("three"), { placement: "over", startSec: 1, durationSec: 2 });
  assert.deepEqual(over.timeline.tracks.map((track) => track.kind), ["visual", "visual", "text", "audio"]);
  const placed = findItem(over.timeline, over.changedItemIds[0]!)!;
  assert.equal(placed.track.id, over.timeline.tracks[1]!.id);
  assert.deepEqual([placed.item.from, placed.item.durationInFrames], [FPS, 2 * FPS]);

  // The same layer is used again where it's free, and a new one where it isn't.
  const later = addMediaEdit(over.timeline, clip("four"), { placement: "over", startSec: 4 });
  assert.equal(later.timeline.tracks.length, 4);
  const clashing = addMediaEdit(later.timeline, clip("five"), { placement: "over", startSec: 2 });
  assert.equal(clashing.timeline.tracks.length, 5);
});
