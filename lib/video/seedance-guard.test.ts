import assert from "node:assert/strict";
import test from "node:test";
import { imageExtForMime } from "@/lib/storage/upload-key";
import {
  isSeedanceFaceMessage,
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

test("the refusal says what to do and carries the call that makes a new still from words alone", () => {
  const error = new SeedanceFaceError("uploads/u/a.png", "not_seedream", "A woman in a red coat", "9:16");
  assert.ok(error.message.startsWith(SEEDANCE_FACE_MESSAGE));
  assert.match(error.message, /Wan 3\.0/);
  // Reference pictures are what Seedance refuses, so the fix never sends one.
  assert.deepEqual(error.fix, {
    tool: "generate_image",
    args: { model: "seedream-5-5", prompt: "A woman in a red coat", format: "9:16" },
    replaces: "uploads/u/a.png",
  });
});

test("there is no fix when a new still could not keep what the picture shows", () => {
  assert.equal(seedreamFix("uploads/u/a.png", "not_seedream", null), null);
  assert.equal(seedreamFix("uploads/u/a.png", "references", "A woman in a red coat"), null);
  assert.equal(seedreamFix("uploads/u/a.png", "expired", "The man from picture 1 on the porch"), null);
  assert.equal(seedreamFix("uploads/u/a.png", "expired", "Edit this picture. Make it night."), null);
});

test("a refused character picture has no fix, because a new face would be someone else", () => {
  const error = new SeedanceFaceError("uploads/u/face.jpg", "expired", "A man in a suit", "9:16", "char-1");
  assert.equal(error.fix, null);
  assert.match(error.message, /more than 30 days ago/);
});

test("the refusal is recognised in today's wording and on videos paused before it changed", () => {
  assert.equal(isSeedanceFaceMessage(SEEDANCE_FACE_MESSAGE), true);
  assert.equal(
    isSeedanceFaceMessage("Seedance only accepts faces made with Seedream. Regenerate this still with Seedream 5.5, or pick another model (e.g. Kling 4.0)."),
    true,
  );
  assert.equal(isSeedanceFaceMessage("Kling can't take new videos right now."), false);
  assert.equal(isSeedanceFaceMessage(null), false);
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

test("the provider's own refusal is kept when the shown message is cleaned up", async () => {
  const { providerMessageOf } = await import("./model-choice");
  assert.equal(providerMessageOf(new Error(PROVIDER_REFUSAL), SEEDANCE_FACE_MESSAGE), PROVIDER_REFUSAL);
  assert.equal(providerMessageOf(new Error(SEEDANCE_FACE_MESSAGE), SEEDANCE_FACE_MESSAGE), undefined);
});
