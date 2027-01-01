import assert from "node:assert/strict";
import test from "node:test";
import { addAsset, addItem, createVideoItem } from "@/lib/editor/operations";
import { emptyTimeline, findItem, type Asset, type VideoItem } from "@/lib/editor/schema";
import { batchPlan } from "./edit-builders";

const film = () => {
  let timeline = emptyTimeline("9:16");
  const ids: string[] = [];
  for (const [index, id] of ["a", "b"].entries()) {
    const file: Asset = { id, kind: "video", source: { type: "upload", key: `uploads/u/${id}` }, name: id, durationInFrames: 300, width: 1080, height: 1920 };
    const clip = { ...createVideoItem(file, index * 120), trimStart: 90, durationInFrames: 120 };
    timeline = addItem(addAsset(timeline, file), clip);
    ids.push(clip.id);
  }
  return { timeline, a: ids[0]!, b: ids[1]! };
};

test("a batch can name a clip that an earlier step in it made", () => {
  const { timeline, a, b } = film();
  const { timeline: next } = batchPlan([
    { tool: "edit_freeze_frame", args: { itemId: a, atSec: 2, seconds: 1 } },
    { tool: "edit_punch_in", args: { itemId: "$1.2", scale: 1.4, style: "cut" } },
    { tool: "edit_make_cut", args: { firstId: "$1.last", secondId: b, kind: "dip-black", seconds: 0.5 } },
  ]).edit(timeline);
  const row = [...findItem(next, a)!.track.items].sort((one, two) => one.from - two.from) as VideoItem[];
  assert.equal(row.length, 4);
  assert.equal(row[1]!.freeze, true);
  assert.ok(row[1]!.keyframes?.length || row[1]!.transform.scale === 1.4);
  assert.equal(findItem(next, b)!.item.transitionIn?.type, "dip-black");
});

test("a batch that fails names the step, and changes nothing", () => {
  const { timeline, a } = film();
  const before = structuredClone(timeline);
  assert.throws(
    () => batchPlan([{ tool: "edit_set_speed", args: { itemId: a, speed: 2 } }, { tool: "edit_trim", args: { itemId: "missing", endSec: 1 } }]).edit(timeline),
    /2|missing|edit_trim/,
  );
  assert.deepEqual(timeline, before);
});
