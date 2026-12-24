import assert from "node:assert/strict";
import test from "node:test";
import { isFrameExtractionFailure, isRendererError, RenderFailed, RENDER_FAILED_MESSAGE } from "./render-failure";

const TIMEOUT =
  'A delayRender() "Fetching http://localhost:3000/proxy?src=https%3A%2F%2Fwww.example.com%2Fbackgrounds%2Fmidnight.mp4&time=0.7&transparent=false&toneMapped=true from server" was called but not cleared after 28000ms. See https://remotion.dev/docs/timeout for help.';
const NO_FRAME =
  "Compositor error: No frame found at position 10752 for source /tmp/remotion-assets-dir/4391.mp4 (original source = https://www.example.com/backgrounds/midnight.mp4).";

test("a frame the renderer couldn't read is tried once more", () => {
  assert.equal(isFrameExtractionFailure(new Error(TIMEOUT)), true);
  assert.equal(isFrameExtractionFailure(new Error(NO_FRAME)), true);
  assert.equal(isFrameExtractionFailure(new Error('A delayRender() "Loading caption fonts" was called but not cleared after 28000ms.')), false);
  assert.equal(isFrameExtractionFailure(new Error("Pick a voice to read the text.")), false);
  assert.equal(isFrameExtractionFailure(null), false);
});

test("the renderer's own words are recognised, and ours are left alone", () => {
  assert.equal(isRendererError(new Error(TIMEOUT)), true);
  assert.equal(isRendererError(new Error(NO_FRAME)), true);
  assert.equal(isRendererError(new Error('A delayRender() "Loading caption fonts" was called but not cleared after 28000ms.')), true);
  assert.equal(isRendererError(new Error("That background clip isn't in your library.")), false);
  assert.equal(isRendererError(new Error("The voice didn't come back. Try again.")), false);
  assert.equal(isRendererError(undefined), false);
});

test("a failed render tells the person something plain", () => {
  const error = new RenderFailed();
  assert.equal(error.message, RENDER_FAILED_MESSAGE);
  assert.ok(!/localhost|remotion|ffmpeg/i.test(RENDER_FAILED_MESSAGE));
  assert.equal(isRendererError(error), false);
});
