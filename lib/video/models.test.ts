import assert from "node:assert/strict";
import test from "node:test";
import {
  clipDuration,
  clipResolution,
  GENERATION_MODELS,
  generationModelById,
  generationModelBySlug,
  isVideoProvider,
  supportsReferenceImages,
} from "./models";

test("every footage model accepts a reference picture", () => {
  // A talking-head model animates one picture to a voice track. It takes no reference pictures.
  for (const model of GENERATION_MODELS.filter((item) => !item.talkingHead)) {
    assert.equal(supportsReferenceImages(model), true, model.id);
  }
});

test("every generation model names a known provider", () => {
  for (const model of GENERATION_MODELS) {
    assert.equal(isVideoProvider(model.provider), true, model.id);
  }
});

test("Gemini Omni goes to Google and snaps to 3–15 second portrait or landscape clips", () => {
  const omni = generationModelById("omni");
  assert.ok(omni);
  assert.equal(omni.provider, "google");
  assert.equal(clipDuration(2, omni.durations), 3);
  assert.equal(clipDuration(30, omni.durations), 15);
  assert.equal(clipResolution(omni.resolutions), "720p");
  assert.deepEqual([...omni.aspectRatios].sort(), ["16:9", "9:16"]);
});

test("a job saved on Omni 1.1 resolves to Omni 1.2", () => {
  assert.equal(generationModelBySlug("google/gemini-omni-1.1-flash")?.slug, "google/gemini-omni-1.2-flash");
  assert.equal(generationModelBySlug("alibaba/wan-2.7")?.slug, "alibaba/wan-3.0");
  assert.equal(generationModelBySlug("google/gemini-omni-1.2-flash")?.id, "omni");
});
