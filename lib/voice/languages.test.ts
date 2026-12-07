import assert from "node:assert/strict";
import test from "node:test";
import { speechRequestBody } from "@/lib/production/adapters/elevenlabs";
import { detectSpeechLanguage, SAMPLE_LANGUAGES, sampleLanguage, speechPlan } from "./languages";

test("Hebrew goes to eleven_v3 with its language named; other text stays on the model asked for", () => {
  assert.equal(detectSpeechLanguage("זה בלתי נתפס!"), "he");
  assert.equal(detectSpeechLanguage("This is fine."), null);
  assert.deepEqual(speechPlan("זה בלתי נתפס!"), { models: ["eleven_v3", "eleven_multilingual_v2"], languageCode: "he" });
  assert.deepEqual(speechPlan("Hi there", undefined, "he"), { models: ["eleven_v3", "eleven_multilingual_v2"], languageCode: "he" });
  assert.deepEqual(speechPlan("Hola", undefined, "es"), {
    models: ["eleven_multilingual_v2", "eleven_turbo_v2_5"],
    languageCode: null,
  });
  assert.deepEqual(speechPlan("Hello", "eleven_turbo_v2_5").models, ["eleven_turbo_v2_5", "eleven_multilingual_v2"]);
});

test("v3 is named the language and keeps its own voice settings; v2 never gets a language code", () => {
  assert.deepEqual(speechRequestBody("שלום", "eleven_v3", { cloned: true }, "he"), { text: "שלום", model_id: "eleven_v3", language_code: "he" });
  const v2 = speechRequestBody("Hello", "eleven_multilingual_v2", { cloned: true }, "he");
  assert.equal(v2.language_code, undefined);
  assert.ok(v2.voice_settings);
});

test("every sample language has a line, and an unknown one falls back to English", () => {
  for (const language of SAMPLE_LANGUAGES) assert.ok(language.line.length > 10, language.code);
  assert.equal(sampleLanguage("xx").code, "en");
  assert.equal(sampleLanguage("he").code, "he");
  assert.equal(detectSpeechLanguage(sampleLanguage("he").line), "he");
});
