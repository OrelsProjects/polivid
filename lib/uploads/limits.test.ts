import assert from "node:assert/strict";
import test from "node:test";
import { MAX_IMAGE_BYTES, MAX_MEDIA_BYTES, MAX_UPLOAD_PARTS, UPLOAD_PART_BYTES, uploadPartCount, uploadSizeProblem } from "./limits";

/** Vercel's request limit. A piece, plus its headers, has to stay under it. */
const VERCEL_BODY_BYTES = 4.5 * 1024 * 1024;

test("every piece fits in one Vercel request, and the largest file fits in the allowed pieces", () => {
  assert.ok(UPLOAD_PART_BYTES < VERCEL_BODY_BYTES);
  assert.equal(uploadPartCount(MAX_MEDIA_BYTES), MAX_UPLOAD_PARTS);
  assert.equal(uploadPartCount(UPLOAD_PART_BYTES), 1);
  assert.equal(uploadPartCount(UPLOAD_PART_BYTES + 1), 2);
});

test("a file over its limit is named, with its size and the limit", () => {
  assert.equal(uploadSizeProblem({ name: "a.mp4", type: "video/mp4", size: MAX_MEDIA_BYTES }), null);
  assert.equal(uploadSizeProblem({ name: "a.jpg", type: "image/jpeg", size: MAX_IMAGE_BYTES }), null);
  assert.equal(
    uploadSizeProblem({ name: "clip.mov", type: "video/quicktime", size: 32 * 1024 * 1024 }),
    "clip.mov is 32.0 MB. Keep videos and audio under 20 MB.",
  );
  assert.equal(
    uploadSizeProblem({ name: "me.jpg", type: "image/jpeg", size: 6 * 1024 * 1024 }),
    "me.jpg is 6.0 MB. Keep pictures under 4 MB.",
  );
});
