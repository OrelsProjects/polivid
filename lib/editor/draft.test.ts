import assert from "node:assert/strict";
import test from "node:test";
import { draftTitle, MAX_EDIT_TITLE, spokenVideoId } from "./draft";
import { addItem, createVideoItem } from "./operations";
import { emptyTimeline, type Asset } from "./schema";

const clip = (id: string): Asset => ({ id, kind: "video", source: { type: "video", videoId: `video-${id}` }, name: id, durationInFrames: 90, width: null, height: null });

test("a draft gets a name no other edit has", () => {
  assert.equal(draftTitle("Launch", ["Launch"]), "Launch (draft)");
  assert.equal(draftTitle("Launch", ["Launch", "Launch (draft)"]), "Launch (draft 2)");
  assert.equal(draftTitle("Launch (draft 2)", ["Launch (draft)", "Launch (draft 2)"]), "Launch (draft 3)");
  assert.equal(draftTitle("  ", []), "Untitled edit (draft)");
  const long = draftTitle("x".repeat(MAX_EDIT_TITLE), []);
  assert.equal(long.length, MAX_EDIT_TITLE);
  assert.match(long, / ?\(draft\)$/);
});

test("captions follow the edit's own video, or the one a draft starts with", () => {
  const empty = emptyTimeline("9:16");
  assert.equal(spokenVideoId({ sourceVideoId: null, timeline: empty }), null);
  const two = addItem(addItem({ ...empty, assets: [clip("a"), clip("b")] }, createVideoItem(clip("b"), 90)), createVideoItem(clip("a"), 0));
  assert.equal(spokenVideoId({ sourceVideoId: null, timeline: two }), "video-a");
  assert.equal(spokenVideoId({ sourceVideoId: "original", timeline: two }), "original");
});
