import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_PROMPTS } from "@/lib/voice/constants";
import { parseCharacterFields, recordedSamplesProblem, uploadedSamplesProblem } from "./input";

test("a character needs a name and a picture", () => {
  assert.throws(() => parseCharacterFields({ name: "A", imageKey: "uploads/u/a.png" }), /name/);
  assert.throws(() => parseCharacterFields({ name: "Maya", imageKey: "" }), /picture/);
  const fields = parseCharacterFields({ name: "Maya", imageKey: "uploads/u/a.png", voiceMode: "none" });
  assert.equal(fields.name, "Maya");
  assert.equal(fields.imageKey, "uploads/u/a.png");
  assert.equal(fields.voiceMode, "none");
});

test("a designed voice needs a preview and a description", () => {
  assert.throws(
    () => parseCharacterFields({ name: "Maya", imageKey: "uploads/u/a.png", voiceMode: "designed" }),
    /designed/,
  );
  assert.throws(
    () =>
      parseCharacterFields({
        name: "Maya",
        imageKey: "uploads/u/a.png",
        voiceMode: "designed",
        generatedVoiceId: "gen_1",
        voiceDescription: "short",
      }),
    /Describe/,
  );
  const fields = parseCharacterFields({
    name: "Maya",
    imageKey: "uploads/u/a.png",
    voiceMode: "designed",
    generatedVoiceId: "gen_1",
    voiceDescription: "A calm, warm news anchor voice",
  });
  assert.equal(fields.generatedVoiceId, "gen_1");
});

test("a premade voice has to be one on the list", () => {
  const base = { name: "Maya", imageKey: "uploads/u/a.png", voiceMode: "premade" };
  assert.throws(() => parseCharacterFields(base), /premade/);
  assert.throws(() => parseCharacterFields({ ...base, premadeVoiceId: "nobody" }), /premade/);
  assert.equal(parseCharacterFields({ ...base, premadeVoiceId: "talia" }).premadeVoiceId, "talia");
  assert.equal(parseCharacterFields({ ...base, voiceMode: "none", premadeVoiceId: "talia" }).premadeVoiceId, "");
});

test("recorded samples need every part", () => {
  assert.match(recordedSamplesProblem([]) ?? "", /Record all/);
  const take = (index: number) => ({ size: 8_000, type: "audio/webm", name: `${index}.webm` });
  assert.match(recordedSamplesProblem([take(0), take(1), take(2)]) ?? "", /Record all/);
  assert.equal(recordedSamplesProblem(SAMPLE_PROMPTS.map((_, index) => take(index))), null);
});

test("uploaded voice files: one to five readable files with enough sound", () => {
  const wav = (size: number, name = "clip.wav") => ({ size, type: "audio/wav", name });
  assert.equal(uploadedSamplesProblem([wav(50_000)]), null);
  assert.match(uploadedSamplesProblem([]) ?? "", /Add a video or recording/);
  assert.match(uploadedSamplesProblem(Array.from({ length: 6 }, () => wav(50_000))) ?? "", /at most 5/);
  assert.match(uploadedSamplesProblem([wav(100)]) ?? "", /too little speech/);
  assert.match(uploadedSamplesProblem([wav(9_000_000)]) ?? "", /too long/);
  assert.match(uploadedSamplesProblem([{ size: 50_000, type: "text/plain", name: "a.txt" }]) ?? "", /isn't audio/);
  assert.equal(parseCharacterFields({ name: "Maya", imageKey: "k", voiceMode: "uploaded" }).voiceMode, "uploaded");
});
