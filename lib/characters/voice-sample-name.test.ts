import assert from "node:assert/strict";
import test from "node:test";
import { voiceSampleFileName } from "./clip-tools";
import { audioSampleType } from "@/lib/voice/constants";

test("a voice sample keeps its own type in its file name, so the server reads it right", () => {
  const cases: [string, string][] = [
    ["audio/mpeg", "clip-1.mp3"],
    ["audio/mp4", "clip-1.m4a"],
    ["audio/x-m4a", "clip-1.m4a"],
    ["audio/webm;codecs=opus", "clip-1.webm"],
    ["audio/wav", "clip-1.wav"],
    ["", "clip-1.wav"],
  ];
  for (const [type, name] of cases) {
    const fileName = voiceSampleFileName(new Blob([new Uint8Array(4)], { type }), 0);
    assert.equal(fileName, name, type);
    assert.ok(audioSampleType(type, fileName), `${type} is accepted by the server`);
  }
});
