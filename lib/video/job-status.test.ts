import assert from "node:assert/strict";
import test from "node:test";
import { assertJobTransition, JobTransitionError, progressFor, readJobInput, stepIsComplete } from "./job-status";

test("allows the legal video job moves", () => {
  assert.doesNotThrow(() => assertJobTransition("queued", "running"));
  assert.doesNotThrow(() => assertJobTransition("queued", "canceled"));
  assert.doesNotThrow(() => assertJobTransition("running", "succeeded"));
  assert.doesNotThrow(() => assertJobTransition("running", "failed"));
  assert.doesNotThrow(() => assertJobTransition("running", "canceled"));
  assert.doesNotThrow(() => assertJobTransition("running", "paused"));
  assert.doesNotThrow(() => assertJobTransition("paused", "running"));
  assert.doesNotThrow(() => assertJobTransition("paused", "canceled"));
  assert.doesNotThrow(() => assertJobTransition("failed", "running"));
});

test("rejects illegal video job moves", () => {
  const illegal: Array<[Parameters<typeof assertJobTransition>[0], Parameters<typeof assertJobTransition>[1]]> = [
    ["queued", "succeeded"],
    ["queued", "failed"],
    ["running", "queued"],
    ["succeeded", "running"],
    ["succeeded", "failed"],
    ["failed", "queued"],
    ["failed", "canceled"],
    ["canceled", "running"],
    ["queued", "paused"],
    ["paused", "succeeded"],
    ["succeeded", "paused"],
  ];
  for (const [from, to] of illegal) {
    assert.throws(() => assertJobTransition(from, to), JobTransitionError);
  }
});

test("reads the prompt stored on a video job", () => {
  assert.deepEqual(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "alibaba/wan-3.0",
    }),
    {
      prompt: "A man walking down Paris",
      format: "9:16",
      length: 5,
      model: "alibaba/wan-3.0",
      mode: "",
      tool: "",
      media: "",
      op: "",
      opValue: "",
      orientation: "",
      keepSound: true,
      smoothTransitions: null,
      skitPlan: [],
      startFrameKey: "",
      characterStillKey: "",
      appendToProjectId: "",
      characterVoice: true,
      cast: [],
      mediaRanges: [],
      backgroundId: "",
      backgroundKey: "",
      verbatim: false,
      sourceUrl: "",
      tier: "",
      resolution: "",
      imageKey: "",
      mediaKey: "",
      referenceKeys: [],
      showText: true,
      projectId: "",
      presetId: "",
      visualDirection: "",
      characterId: "",
    voiceId: "",
      characterNote: "",
      characterRefs: 0,
      characterLookId: "",
      referenceClipKey: "",
      songId: "",
      vo: "",
      direction: "",
      scene: "",
      directionKeys: [],
      sceneKeys: [],
      cuts: [],
      clips: 0,
      brief: {
        subject: "",
        setting: "",
        director: "",
        style: "",
        mustKeep: "",
        mustAvoid: "",
      },
      attachmentRoles: [],
      layout: null,
      captioning: null,
    },
  );
  assert.deepEqual(readJobInput(null), {
    prompt: "Untitled video",
    format: "9:16",
    length: 0,
    model: "",
    mode: "",
    tool: "",
    media: "",
    op: "",
    opValue: "",
    orientation: "",
    keepSound: true,
    smoothTransitions: null,
    skitPlan: [],
    startFrameKey: "",
    characterStillKey: "",
    appendToProjectId: "",
    characterVoice: true,
    cast: [],
    mediaRanges: [],
    backgroundId: "",
    backgroundKey: "",
    verbatim: false,
    sourceUrl: "",
    tier: "",
    resolution: "",
    imageKey: "",
    mediaKey: "",
    referenceKeys: [],
    showText: true,
    projectId: "",
    presetId: "",
    visualDirection: "",
    characterId: "",
    voiceId: "",
    characterNote: "",
    characterRefs: 0,
    characterLookId: "",
    referenceClipKey: "",
    songId: "",
    vo: "",
    direction: "",
    scene: "",
    directionKeys: [],
    sceneKeys: [],
    cuts: [],
    clips: 0,
    brief: {
      subject: "",
      setting: "",
      director: "",
      style: "",
      mustKeep: "",
      mustAvoid: "",
    },
    attachmentRoles: [],
    layout: null,
    captioning: null,
  });
  assert.equal(readJobInput({ prompt: "  ", aspectRatio: "square", duration: 1.5 }).format, "9:16");
  assert.deepEqual(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "bytedance/seedance-2.5",
      referenceKey: "uploads/user_abc/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg",
    }).referenceKeys,
    ["uploads/user_abc/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg"],
  );
  assert.deepEqual(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "bytedance/seedance-2.5",
      referenceKeys: [
        "uploads/user_abc/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg",
        "uploads/user_abc/ffffffff-1111-2222-3333-444444444444.png",
      ],
    }).referenceKeys,
    [
      "uploads/user_abc/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jpg",
      "uploads/user_abc/ffffffff-1111-2222-3333-444444444444.png",
    ],
  );
});

test("reads a prompt brief and the role of each picture", () => {
  const input = readJobInput({
    prompt: "A fox crossing a snowy road",
    aspectRatio: "9:16",
    duration: 12,
    model: "alibaba/wan-3.0",
    mode: "prompt",
    brief: { subject: "A rust-orange fox", setting: "Snowy road" },
    attachmentRoles: [{ index: 1, role: "subject" }, { index: 2, role: "nope" }],
    cuts: [{ seconds: 6, camera: "wide", images: [1, 0] }],
  });
  assert.equal(input.brief.subject, "A rust-orange fox");
  assert.equal(input.brief.setting, "Snowy road");
  assert.deepEqual(input.attachmentRoles, [{ index: 1, role: "subject" }]);
  assert.deepEqual(input.cuts, [{ seconds: 6, camera: "wide", images: [1] }]);
});

test("reads a character id from a stored job, including older voiceSettingId payloads", () => {
  assert.equal(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "alibaba/wan-3.0",
      characterId: "11111111-2222-3333-4444-555555555555",
    }).characterId,
    "11111111-2222-3333-4444-555555555555",
  );
  assert.equal(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "alibaba/wan-3.0",
      voiceSettingId: "11111111-2222-3333-4444-555555555555",
    }).characterId,
    "11111111-2222-3333-4444-555555555555",
  );
});

test("reads showText off from a stored job", () => {
  assert.equal(
    readJobInput({
      prompt: "A man walking down Paris",
      aspectRatio: "9:16",
      duration: 5,
      model: "alibaba/wan-3.0",
      showText: false,
    }).showText,
    false,
  );
});

test("a skipped step stays incomplete until progress enters the next band", () => {
  assert.equal(stepIsComplete("script", "videos", 39), false);
  assert.equal(stepIsComplete("images", "videos", 39), false);
  assert.equal(stepIsComplete("script", "images", 40), true);
  assert.equal(stepIsComplete("images", "videos", 40), true);
  assert.equal(stepIsComplete("videos", "videos", 50), false);
});

test("video progress stays inside the step bands", () => {
  assert.equal(progressFor("script"), 10);
  assert.equal(progressFor("images"), 40);
  assert.equal(progressFor("videos", 0, 4), 40);
  assert.equal(progressFor("videos", 2, 4), 63);
  assert.equal(progressFor("videos", 4, 4), 85);
  assert.equal(progressFor("render"), 98);
  assert.equal(progressFor("finalize"), 100);
});

test("a layout job keeps its style, source video, and checked uploads", () => {
  const input = readJobInput({
    prompt: "Layout",
    aspectRatio: "9:16",
    duration: 11,
    model: "layout-style",
    mode: "layout-style",
    layout: {
      style: "split-presenter",
      sourceVideoId: "929490c0-0f4b-4c91-a5b9-4fe5115e9480",
      media: [
        { key: "uploads/u/post.png", kind: "image", role: "post", note: "  The post  " },
        { key: "not-an-upload", kind: "image", role: "post" },
        { key: "uploads/u/clip.mp4", kind: "video", role: "nope" },
      ],
    },
  });
  assert.deepEqual(input.layout, {
    style: "split-presenter",
    sourceVideoId: "929490c0-0f4b-4c91-a5b9-4fe5115e9480",
    media: [{ key: "uploads/u/post.png", kind: "image", role: "post", note: "The post" }],
  });
  assert.equal(readJobInput({ prompt: "x", layout: { style: "made-up", sourceVideoId: "v" } }).layout, null);
});

test("a job keeps whether its clips run on from one another, and leaves it to the mode when unset", () => {
  assert.equal(readJobInput({ prompt: "Hi", smoothTransitions: true }).smoothTransitions, true);
  assert.equal(readJobInput({ prompt: "Hi", smoothTransitions: false }).smoothTransitions, false);
  assert.equal(readJobInput({ prompt: "Hi" }).smoothTransitions, null);
  assert.equal(readJobInput({ prompt: "Hi", smoothTransitions: "yes" }).smoothTransitions, null);
});

test("a shot added in the editor keeps its start frame, its skit's drawn character and the project it goes back to", () => {
  const read = readJobInput({
    prompt: "[Orel flicks a scroll open] The longer the post, the better.",
    startFrameKey: "uploads/u1/frame.png",
    characterStillKey: "uploads/u1/still.png",
    appendToProjectId: "project-1",
  });
  assert.equal(read.startFrameKey, "uploads/u1/frame.png");
  assert.equal(read.characterStillKey, "uploads/u1/still.png");
  assert.equal(read.appendToProjectId, "project-1");
  assert.equal(readJobInput({ prompt: "Hello there" }).appendToProjectId, "", "other jobs go nowhere");
});
