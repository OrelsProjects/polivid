import "server-only";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createElevenSpeechAdapter, speakWithTimestamps } from "@/lib/production/adapters/elevenlabs";
import type { TimedWord } from "@/lib/video/captions";
import { spreadWords, wordsFromTake } from "@/lib/video/graphics/speech";
import { beatCutTimes, heldVoiceArgs, shotSpans, skitVoiceText, type SkitVoiceLine } from "@/lib/video/skit-voice";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { OFF_VOICE_ID, STUDIO_VOICE_ID } from "./constants";
import { fitNarrationArgs, mixAudioArgs, pausedNarrationArgs, replaceAudioArgs } from "./narration-filter";
import { getCharacter } from "@/lib/characters/store";
import { pointHebrew } from "./niqqud";
import { premadeVoiceById } from "./premade";
import { timesWithoutNiqqud } from "./niqqud-text";

const execFileAsync = promisify(execFile);

export const speakText = async (input: { text: string; voiceId: string; cloned: boolean; language?: string | null }) => {
  const written = input.text.trim();
  if (!written) throw new Error("There is nothing to say.");
  // Hebrew is read with vowels, so the voice doesn't have to guess how each word sounds.
  const text = await pointHebrew(written);
  const job = await createElevenSpeechAdapter().submit(
    {
      modelId: "eleven_multilingual_v2",
      prompt: text,
      text,
      voiceId: input.voiceId,
      settings: input.cloned ? { cloned: true } : undefined,
      language: input.language ?? undefined,
    },
    randomUUID(),
  );
  const bytes = job.outputs[0]?.bytes;
  if (!bytes || bytes.byteLength === 0) throw new Error("The voice didn't come back.");
  return bytes;
};

/**
 * Studio stays the built-in narrator. A character id must belong to this user. A premade voice picked
 * for the video speaks in place of either one's own; with no one speaking, it changes nothing.
 */
export const resolveCharacterVoice = async (userId: string, characterId?: string | null, premadeVoiceId?: string | null) => {
  const id = characterId?.trim() || OFF_VOICE_ID;
  if (id === OFF_VOICE_ID) return null;
  const premade = premadeVoiceById(premadeVoiceId);
  if (premade) return { providerVoiceId: premade.providerVoiceId, cloned: false, name: premade.name };
  if (id === STUDIO_VOICE_ID) return { providerVoiceId: "Maya", cloned: false, name: "Studio narrator" };
  const character = await getCharacter(userId, id);
  if (!character) throw new Error("That character isn't in your library.");
  if (!character.providerVoiceId) return null;
  return {
    providerVoiceId: character.providerVoiceId,
    cloned: character.voiceSource === "recorded" || character.voiceSource === "designed",
    name: character.name,
  };
};

export const resolveNarrationVoice = resolveCharacterVoice;

/** Returns speech audio, or null when this video should stay as filmed. */
export const narrationAudio = async (
  userId: string,
  characterId: string | undefined,
  text: string | undefined,
  premadeVoiceId?: string,
) => {
  if (!characterId || characterId === OFF_VOICE_ID || !text?.trim()) return null;
  const voice = await resolveCharacterVoice(userId, characterId, premadeVoiceId);
  if (!voice) return null;
  return speakText({ text, voiceId: voice.providerVoiceId, cloned: voice.cloned });
};

/** Pads or trims speech so it lasts as long as the picture. */
export const fitNarration = (speech: Uint8Array, durationSec: number) =>
  runVoiceFfmpeg(speech, durationSec, "fitted.mp3", (audioPath, output, duration) =>
    fitNarrationArgs(audioPath, output, duration),
  );

/**
 * Keeps the footage sound under the voice. A clip with no audio stream gets the voice alone, and so
 * does one where `voiceOnly` is asked for: a skit's shots make their own sound, which isn't wanted.
 */
export const mixNarration = (video: Uint8Array, speech: Uint8Array, durationSec: number, voiceOnly = false) =>
  mixVideoAudio(video, speech, durationSec, voiceOnly);

/** Speaks each beat, fits it to that clip, and joins them so the voice follows the picture. */
export const speakFittedBeats = async (
  userId: string,
  characterId: string | undefined,
  beats: readonly { text: string; seconds: number }[],
  premadeVoiceId?: string,
) => {
  if (beats.length === 0) return null;
  const parts: Uint8Array[] = [];
  for (const beat of beats) {
    const seconds = Math.max(0.5, beat.seconds);
    if (!beat.text.trim()) {
      parts.push(await silentNarration(seconds));
      continue;
    }
    const speech = await narrationAudio(userId, characterId, beat.text, premadeVoiceId);
    if (!speech) return null;
    parts.push(await fitNarration(speech, seconds));
  }
  return concatNarration(parts);
};

/**
 * Speaks each beat at its natural pace and joins them. Returns how long each beat's
 * speech runs, so the picture can be cut to the voice instead of the voice to the picture.
 * A beat with a pause gets that much silence after its words, reported separately.
 */
export const speakTimedBeats = async (
  userId: string,
  characterId: string | undefined,
  texts: readonly string[],
  /** Called after each beat is spoken. Throw from it to stop. */
  afterBeat?: (done: number, total: number) => Promise<void>,
  /** Seconds of silence to hold after each beat. Missing entries mean none. */
  pauses: readonly number[] = [],
  premadeVoiceId?: string,
) => {
  const voice = await resolveCharacterVoice(userId, characterId, premadeVoiceId);
  if (!voice) return null;
  const parts: Uint8Array[] = [];
  const spoken: number[] = [];
  const held: number[] = [];
  for (const [index, text] of texts.entries()) {
    const speech = await speakText({ text, voiceId: voice.providerVoiceId, cloned: voice.cloned });
    const seconds = await audioSeconds(speech);
    const pause = pauses[index] ?? 0;
    if (pause > 0) {
      const padded = await runVoiceFfmpeg(speech, pause, "paused.mp3", pausedNarrationArgs);
      parts.push(padded);
      held.push(Math.max(0, (await audioSeconds(padded)) - seconds));
    } else {
      parts.push(speech);
      held.push(0);
    }
    spoken.push(seconds);
    await afterBeat?.(parts.length, texts.length);
  }
  const audio = await concatNarration(parts);
  // Joined MP3 frames can run a few milliseconds off the sum. Rescale so the last cut lands on the last word.
  const total = await audioSeconds(audio);
  const sum = spoken.reduce((all, seconds) => all + seconds, 0) + held.reduce((all, seconds) => all + seconds, 0);
  const scale = sum > 0 && total > 0 ? total / sum : 1;
  return {
    audio,
    seconds: spoken.map((seconds) => seconds * scale),
    pauses: held.map((seconds) => seconds * scale),
  };
};

/**
 * A skit's voice: the whole script read in one take, so it sounds like one person talking, with the
 * script's pauses held between lines. Returns the audio and how long each beat's shot is on screen,
 * so the picture is cut to the voice. If the one take can't be timed, each beat is read in turn
 * and joined with no gaps.
 */
export const speakSkitVoice = async (
  userId: string,
  characterId: string | undefined,
  lines: readonly SkitVoiceLine[],
  premadeVoiceId?: string,
) => {
  if (lines.length === 0 || lines.every((line) => !line.say.trim())) return null;
  const voice = await resolveCharacterVoice(userId, characterId, premadeVoiceId);
  if (!voice) return null;
  const { text, ranges } = skitVoiceText(lines);
  try {
    const pointed = await pointHebrew(text);
    const take = await speakWithTimestamps({ text: pointed, voiceId: voice.providerVoiceId, cloned: voice.cloned });
    // The cuts are found in the written script, so the vowels are taken back out of the timings.
    const alignment = pointed === text ? take.alignment : timesWithoutNiqqud(take.alignment);
    const cuts = beatCutTimes(text, ranges, alignment, await audioSeconds(take.audio));
    if (cuts) {
      const audio = lines.some((line) => line.after > 0)
        ? await runVoiceFfmpeg(take.audio, 0, "held.mp3", (input, output) => heldVoiceArgs(input, output, cuts, lines))
        : take.audio;
      return { audio, spans: shotSpans(cuts, lines) };
    }
    console.error("The skit's one take came back with timings that don't match its words. Reading it beat by beat.");
  } catch (error) {
    console.error("Could not read the skit in one take. Reading it beat by beat.", error);
  }
  const timed = await speakTimedBeats(
    userId,
    characterId,
    lines.map((line) => line.say),
    undefined,
    lines.map((line) => line.after),
    premadeVoiceId,
  );
  if (!timed) return null;
  return { audio: timed.audio, spans: timed.seconds.map((seconds, index) => Math.max(0.5, seconds + (timed.pauses[index] ?? 0))) };
};

/**
 * A script read in one take, with the moment each word is said, so pictures can land on the words.
 * Pauses are held between lines. If the one take can't be timed, each line is read in turn and its
 * words are spread over it, which lands near the words instead of on them.
 */
export const speakScriptWithWords = async (
  userId: string,
  characterId: string | undefined,
  lines: readonly SkitVoiceLine[],
  premadeVoiceId?: string,
): Promise<{ audio: Uint8Array; words: TimedWord[]; seconds: number } | null> => {
  if (lines.length === 0 || lines.every((line) => !line.say.trim())) return null;
  const voice = await resolveCharacterVoice(userId, characterId, premadeVoiceId);
  if (!voice) return null;
  const { text, ranges } = skitVoiceText(lines);
  try {
    const pointed = await pointHebrew(text);
    const take = await speakWithTimestamps({ text: pointed, voiceId: voice.providerVoiceId, cloned: voice.cloned });
    const alignment = pointed === text ? take.alignment : timesWithoutNiqqud(take.alignment);
    const words = wordsFromTake(text, ranges, alignment, lines);
    if (words) {
      if (lines.every((line) => line.after <= 0)) return { audio: take.audio, words, seconds: await audioSeconds(take.audio) };
      const cuts = beatCutTimes(text, ranges, alignment, await audioSeconds(take.audio));
      if (cuts) {
        const audio = await runVoiceFfmpeg(take.audio, 0, "held.mp3", (input, output) => heldVoiceArgs(input, output, cuts, lines));
        return { audio, words, seconds: await audioSeconds(audio) };
      }
    }
    console.error("The one take came back with timings that don't match its words. Reading it line by line.");
  } catch (error) {
    console.error("Could not read the script in one take. Reading it line by line.", error);
  }
  const timed = await speakTimedBeats(
    userId,
    characterId,
    lines.map((line) => line.say),
    undefined,
    lines.map((line) => line.after),
    premadeVoiceId,
  );
  if (!timed) return null;
  let at = 0;
  const words = lines.flatMap((line, index) => {
    const spoken = spreadWords(line.say, at, timed.seconds[index] ?? 0);
    at += (timed.seconds[index] ?? 0) + (timed.pauses[index] ?? 0);
    return spoken;
  });
  return { audio: timed.audio, words, seconds: await audioSeconds(timed.audio) };
};

const audioSeconds = async (bytes: Uint8Array) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-voice-"));
  try {
    const file = path.join(dir, "speech.mp3");
    await writeFile(file, bytes);
    const probe = await probeFile(file);
    if (!(probe.durationSec > 0)) throw new Error("The voice came back empty.");
    return probe.durationSec;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

const silentNarration = (durationSec: number) =>
  runVoiceFfmpeg(new Uint8Array(), durationSec, "silence.mp3", (_audio, output, duration) => [
    "-y",
    "-f",
    "lavfi",
    "-t",
    String(duration),
    "-i",
    "anullsrc=channel_layout=stereo:sample_rate=48000",
    "-c:a",
    "libmp3lame",
    "-q:a",
    "6",
    output,
  ]);

const concatNarration = async (parts: Uint8Array[]) => {
  if (parts.length === 1) return parts[0]!;
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-voice-"));
  try {
    const files = await Promise.all(
      parts.map(async (bytes, index) => {
        const file = path.join(dir, `beat-${index}.mp3`);
        await writeFile(file, bytes);
        return file;
      }),
    );
    const list = path.join(dir, "list.txt");
    await writeFile(list, files.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join("\n"));
    const output = path.join(dir, "joined.mp3");
    await execFileAsync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", output], {
      timeout: 120_000,
    });
    return new Uint8Array(await readFile(output));
  } catch (error) {
    console.error("Could not join the voice beats", error);
    throw new Error("Couldn't add the voice to this video.");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

const mixVideoAudio = async (video: Uint8Array, audio: Uint8Array, durationSec: number, voiceOnly: boolean) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-voice-"));
  try {
    const videoPath = path.join(dir, "picture.mp4");
    const audioPath = path.join(dir, "speech.mp3");
    const output = path.join(dir, "voiced.mp4");
    await writeFile(videoPath, video);
    await writeFile(audioPath, audio);
    const probe = await probeFile(videoPath).catch(() => null);
    const duration = probe?.durationSec && probe.durationSec > 0.4 ? probe.durationSec : durationSec;
    const args = probe?.hasAudio && !voiceOnly
      ? mixAudioArgs(videoPath, audioPath, output, duration)
      : replaceAudioArgs(videoPath, audioPath, output, duration);
    await execFileAsync("ffmpeg", args, { timeout: 120_000 });
    return new Uint8Array(await readFile(output));
  } catch (error) {
    if (error instanceof Error && /voice|library|say/i.test(error.message)) throw error;
    console.error("Could not add narration", error);
    throw new Error("Couldn't add the voice to this video.");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

const runVoiceFfmpeg = async (
  audio: Uint8Array,
  durationSec: number,
  outputName: string,
  argsFor: (audioPath: string, output: string, duration: number) => string[],
) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-voice-"));
  try {
    const audioPath = path.join(dir, "speech.mp3");
    const output = path.join(dir, outputName);
    await writeFile(audioPath, audio);
    await execFileAsync("ffmpeg", argsFor(audioPath, output, durationSec), { timeout: 120_000 });
    return new Uint8Array(await readFile(output));
  } catch (error) {
    console.error("Could not fit narration", error);
    throw new Error("Couldn't add the voice to this video.");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};
