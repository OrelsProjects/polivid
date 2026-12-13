import assert from "node:assert/strict";
import test from "node:test";
import { videoJobCredits } from "@/lib/billing/estimate";
import { creditsForToolInput } from "@/lib/tools/tool-credits";
import { describeModeTier, resolveModeTier, VIDEO_MODES } from "@/lib/video/modes";
import { scriptSize } from "@/lib/video/script-markup";
import { modelFitsMode, GENERATION_MODELS, isTalkingHeadMode } from "@/lib/video/models";
import { twinTier, twinUsd } from "./pricing";

test("Twin Video costs sync.so's price per second, 100 credits a dollar", () => {
  assert.equal(videoJobCredits({ mode: "twin", tier: "pro", length: 15 }), 75);
  assert.equal(videoJobCredits({ mode: "twin", tier: "low", length: 15 }), 75);
  assert.equal(videoJobCredits({ mode: "twin", tier: "ultra", length: 15 }), Math.ceil(15 * 0.08325 * 100));
  assert.equal(videoJobCredits({ mode: "twin", tier: "pro", length: 60 }), 300);
  // The job minimum still applies to a two-second line.
  assert.equal(videoJobCredits({ mode: "twin", tier: "pro", length: 1 }), 5);
  assert.equal(twinUsd(120, "pro"), 3, "capped at the 60 second limit");
});

test("the tool call is priced from how long its script takes to say", () => {
  const script = "word ".repeat(50).trim();
  const seconds = Math.max(2, scriptSize(script).seconds);
  assert.equal(creditsForToolInput("make_twin_video", { prompt: script, format: "9:16", tier: "pro" }), Math.ceil(seconds * 0.05 * 100));
});

test("the tiers map to sync.so models and sizes, and no footage model films Twin Video", () => {
  assert.equal(twinTier("low").resolution, "720p");
  assert.equal(twinTier("pro").syncModel, "lipsync-2");
  assert.equal(twinTier("ultra").syncModel, "lipsync-2-pro");
  assert.equal(twinTier(undefined).resolution, "1080p");
  const resolved = resolveModeTier("twin", "pro");
  assert.equal(resolved?.model, null);
  assert.equal(resolved?.resolution, "1080p");
  assert.equal(describeModeTier(resolved!.mapping).name, "sync lipsync-2");
  assert.ok(isTalkingHeadMode("twin"), "one continuous take, so layout styles accept it");
  assert.ok(GENERATION_MODELS.every((model) => !modelFitsMode(model, "twin")));
  // Avatar and UGC still film with their talking-head models.
  assert.ok(GENERATION_MODELS.some((model) => modelFitsMode(model, "avatar")));
  assert.ok(VIDEO_MODES.some((mode) => mode.id === "twin" && mode.status === "live"));
});
