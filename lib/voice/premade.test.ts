import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { deleteInstantVoice, resolveVoiceId } from "@/lib/production/adapters/elevenlabs";
import { modeTakesPremadeVoice } from "./constants";
import { PREMADE_VOICES, premadeVoiceById, premadeVoiceByProvider, premadeVoiceSample } from "./premade";

test("ten premade voices, each its own, with a sample to hear", () => {
  assert.equal(PREMADE_VOICES.length, 10);
  assert.equal(new Set(PREMADE_VOICES.map((voice) => voice.id)).size, 10);
  assert.equal(new Set(PREMADE_VOICES.map((voice) => voice.providerVoiceId)).size, 10);
  for (const voice of PREMADE_VOICES) {
    assert.ok(existsSync(path.join(process.cwd(), "public", premadeVoiceSample(voice.id))), voice.id);
    assert.equal(premadeVoiceByProvider(voice.providerVoiceId)?.id, voice.id);
  }
  assert.equal(premadeVoiceById("nobody"), null);
  assert.equal(premadeVoiceByProvider(null), null);
});

test("a premade voice's name finds its ElevenLabs voice without listing the account's", async () => {
  assert.equal(await resolveVoiceId("talia"), premadeVoiceById("talia")!.providerVoiceId);
});

test("a premade voice is never deleted from ElevenLabs when a character stops using it", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return new Response(null, { status: 200 });
  });
  for (const voice of PREMADE_VOICES) await deleteInstantVoice(voice.providerVoiceId);
  assert.deepEqual(calls, []);
});

test("a premade voice speaks in spoken videos, and a lyrics video or a swap keeps its own", () => {
  for (const mode of [undefined, "prompt", "voiceover", "shorts", "avatar", "ugc", "skit", "image"]) {
    assert.equal(modeTakesPremadeVoice(mode), true, String(mode));
  }
  for (const mode of ["lyrics", "swap", "music", "edit", "direct"]) assert.equal(modeTakesPremadeVoice(mode), false, mode);
});
