import assert from "node:assert/strict";
import test from "node:test";
import {
  inListedOrder,
  isEligibleStarter,
  MAX_STARTER_PICTURES,
  parseStarterIds,
  starterPictures,
} from "./starter-rules";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

test("starter ids are read from commas or spaces, and anything else is dropped", () => {
  assert.deepEqual(parseStarterIds(`${A}, ${B}`), [A, B]);
  assert.deepEqual(parseStarterIds(`${A}\n${B.toUpperCase()}  ${A}`), [A, B], "case and repeats");
  assert.deepEqual(parseStarterIds("not-an-id, ,"), []);
  assert.deepEqual(parseStarterIds(undefined), []);
  assert.deepEqual(parseStarterIds(""), []);
});

test("only a character with a picture and a designed voice can be a presenter", () => {
  const ok = { imageKey: "uploads/u/a.png", providerVoiceId: "v1", voiceSource: "designed" };
  assert.equal(isEligibleStarter(ok), true);
  assert.equal(isEligibleStarter({ ...ok, voiceSource: "recorded" }), false, "a cloned voice is never shared");
  assert.equal(isEligibleStarter({ ...ok, providerVoiceId: null }), false, "no voice");
  assert.equal(isEligibleStarter({ ...ok, imageKey: null }), false, "no picture");
});

test("presenters come back in the order the setting lists them", () => {
  const rows = [{ id: B }, { id: A }];
  assert.deepEqual(inListedOrder(rows, [A, B]), [{ id: A }, { id: B }]);
  assert.deepEqual(inListedOrder(rows, [A, "missing"]), [{ id: A }]);
});

test("the main picture is copied first, clips are skipped, and the count is capped", () => {
  const image = (key: string, label = "other") => ({ kind: "image", key, label, lookId: null, caption: null });
  const row = {
    imageKey: "main.png",
    media: [
      image("side.png", "profile"),
      { kind: "video", key: "clip.mp4", label: "other", lookId: null, caption: null },
      image("main.png", "face"),
      image("side.png", "profile"),
    ],
  };
  assert.deepEqual(
    starterPictures(row).map((picture) => picture.key),
    ["main.png", "side.png"],
  );

  const legacy = starterPictures({ imageKey: "main.png", media: [image("side.png")] });
  assert.deepEqual(legacy[0], { key: "main.png", label: "face", lookId: null, caption: null }, "main picture missing from the library");

  const many = { imageKey: "0.png", media: Array.from({ length: 20 }, (_, index) => image(`${index}.png`)) };
  assert.equal(starterPictures(many).length, MAX_STARTER_PICTURES);
});
