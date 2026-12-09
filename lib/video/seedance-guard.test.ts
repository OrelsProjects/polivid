import assert from "node:assert/strict";
import test from "node:test";
import { imageExtForMime } from "@/lib/storage/upload-key";
import {
  isSeedanceFaceRefusal,
  isSeedanceModel,
  SEEDANCE_FACE_MESSAGE,
  SeedanceFaceError,
  seedreamFix,
} from "./seedance-guard";

const PROVIDER_REFUSAL =
  "HTTP 400: The request failed because the input image 'content[1]' may contain real person. To use a face, generate it with bytedance-seed/seedream-5-5 or bytedance-seed/seedream-5-0-lite on OpenRouter, then send that image unmodified in place of the rejected one within 30 days.";

test("Seedance 2.5 and 2.0 are guarded, by id or slug, and nothing else is", () => {
  assert.equal(isSeedanceModel("seedance"), true);
  assert.equal(isSeedanceModel("seedance-20"), true);
  assert.equal(isSeedanceModel("bytedance/seedance-2.5"), true);
  assert.equal(isSeedanceModel("bytedance/seedance-2.0"), true);
  assert.equal(isSeedanceModel("kling-4"), false);
  assert.equal(isSeedanceModel("alibaba/wan-3.0"), false);
  assert.equal(isSeedanceModel(undefined), false);
});

test("the refusal says what to do and carries the one call that fixes it", () => {
  const error = new SeedanceFaceError("uploads/u/a.png", "not_seedream", "A woman in a red coat", "9:16");
  assert.ok(error.message.startsWith(SEEDANCE_FACE_MESSAGE));
  assert.match(error.message, /Kling 4\.0/);
  assert.deepEqual(error.fix, {
    tool: "generate_image",
    args: { model: "seedream-5-5", prompt: "A woman in a red coat", referenceKeys: ["uploads/u/a.png"], format: "9:16" },
  });
});

test("a refused picture with no known prompt is drawn again as it is", () => {
  const fix = seedreamFix("uploads/u/a.png", null);
  assert.equal(fix.tool, "generate_image");
  assert.match(fix.tool === "generate_image" ? fix.args.prompt : "", /same picture/i);
});

test("a refused character picture gets a Seedream portrait for that character", () => {
  const error = new SeedanceFaceError("uploads/u/face.jpg", "expired", null, "9:16", "char-1");
  assert.equal(error.fix.tool, "create_character_portrait");
  assert.deepEqual(error.fix.args, {
    model: "seedream-5-5",
    characterId: "char-1",
    description: "Keep them exactly as they are in their pictures.",
  });
  assert.match(error.message, /more than 30 days ago/);
});

test("Seedance's own face refusal is recognised", () => {
  assert.equal(isSeedanceFaceRefusal(PROVIDER_REFUSAL), true);
  assert.equal(isSeedanceFaceRefusal("HTTP 500: upstream timeout"), false);
});

test("a JPEG from the provider is stored as .jpg, never renamed to .png", () => {
  assert.equal(imageExtForMime("image/jpeg"), "jpg");
  assert.equal(imageExtForMime("image/png"), "png");
  assert.equal(imageExtForMime("image/webp"), "webp");
});
