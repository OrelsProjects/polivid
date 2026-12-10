import assert from "node:assert/strict";
import test from "node:test";
import { generatorName, imageModelBySlug, imageSlugFor } from "./models";
import { isSeedanceSafeGenerator, savedGenerator, seedanceVerdict, sha256Hex } from "./provenance";

const NOW = new Date("2026-12-09T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const bytes = Uint8Array.from([137, 80, 78, 71, 1, 2, 3, 4]);
const seedream = (overrides: Partial<{ generator: string; sha256: string; createdAt: Date }> = {}) => ({
  generator: "seedream-5-5",
  sha256: sha256Hex(bytes),
  createdAt: new Date(NOW.getTime() - DAY),
  ...overrides,
});

test("the hash is of the exact bytes, so one changed byte gives another hash", () => {
  assert.equal(sha256Hex(bytes), sha256Hex(Uint8Array.from(bytes)));
  const changed = Uint8Array.from(bytes);
  changed[7] = 5;
  assert.notEqual(sha256Hex(changed), sha256Hex(bytes));
  assert.match(sha256Hex(bytes), /^[0-9a-f]{64}$/);
});

test("Seedance takes a fresh, unmodified Seedream still", () => {
  assert.deepEqual(seedanceVerdict(seedream(), bytes, NOW), { ok: true });
  assert.deepEqual(seedanceVerdict(seedream({ generator: "seedream-5-0-lite" }), bytes, NOW), { ok: true });
  assert.deepEqual(
    seedanceVerdict(seedream({ createdAt: new Date(NOW.getTime() - 29 * DAY) }), bytes, NOW),
    { ok: true },
  );
});

test("Seedance refuses a picture with no record or from another model", () => {
  assert.deepEqual(seedanceVerdict(null, bytes, NOW), { ok: false, reason: "not_seedream" });
  assert.deepEqual(seedanceVerdict(seedream({ generator: "gpt-image-2.5-sunburst" }), bytes, NOW), {
    ok: false,
    reason: "not_seedream",
  });
});

test("Seedance refuses a Seedream still 30 days old or more", () => {
  assert.deepEqual(seedanceVerdict(seedream({ createdAt: new Date(NOW.getTime() - 30 * DAY) }), bytes, NOW), {
    ok: false,
    reason: "expired",
  });
  assert.deepEqual(seedanceVerdict(seedream({ createdAt: new Date(NOW.getTime() - 45 * DAY) }), bytes, NOW), {
    ok: false,
    reason: "expired",
  });
});

test("Seedance refuses a Seedream still whose bytes changed", () => {
  const resized = Uint8Array.from([...bytes, 0]);
  assert.deepEqual(seedanceVerdict(seedream(), resized, NOW), { ok: false, reason: "modified" });
});

test("Seedance refuses a Seedream still drawn from reference pictures", () => {
  const generator = savedGenerator("seedream-5-5", true);
  assert.deepEqual(seedanceVerdict(seedream({ generator }), bytes, NOW), { ok: false, reason: "references" });
  assert.equal(isSeedanceSafeGenerator(generator), false);
  assert.equal(savedGenerator("seedream-5-5", false), "seedream-5-5");
  // A still that fails for another reason keeps that reason.
  assert.deepEqual(seedanceVerdict(seedream({ generator: savedGenerator("gpt-image-2.5-sunburst", true) }), bytes, NOW), {
    ok: false,
    reason: "not_seedream",
  });
});

test("the default image models stay as they were, and Seedream is picked by name", () => {
  assert.equal(imageSlugFor(undefined), "openai/gpt-image-2.5-sunburst");
  assert.equal(imageSlugFor("default"), "openai/gpt-image-2.5-sunburst");
  assert.equal(imageSlugFor(undefined, true), "openai/gpt-image-2.5-flare");
  assert.equal(imageSlugFor("seedream-5-5"), "bytedance-seed/seedream-5-5");
  assert.equal(imageSlugFor("seedream-5-5", true), "bytedance-seed/seedream-5-5");
  assert.equal(imageSlugFor("seedream-5-0-lite"), "bytedance-seed/seedream-5-0-lite");
});

test("a picture's generator is saved by its short name", () => {
  assert.equal(generatorName("bytedance-seed/seedream-5-5"), "seedream-5-5");
  assert.equal(generatorName("openai/gpt-image-2.5-sunburst"), "gpt-image-2.5-sunburst");
  assert.equal(imageModelBySlug("openai/gpt-image-2.5-flare"), null);
});
