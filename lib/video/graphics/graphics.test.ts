import assert from "node:assert/strict";
import test from "node:test";
import { TimelineSchema } from "@/lib/editor/schema";
import type { TimedWord } from "../captions";
import { presetById } from "../presets";
import { FPS } from "../schema";
import { parseScript } from "../script-markup";
import { skitVoiceText } from "../skit-voice";
import { fitScene, fitType, safeBox } from "./fit";
import { graphicText, retextElement } from "./graphic";
import { GRAPHICS_MODEL, graphicsSourceFor, isVoicedGraphicsJob, voicedGraphicsCredits } from "./options";
import { enforceScenes, spokenNumbers, type SuggestedScene } from "./rules";
import { notesByWord, spokenLines, spreadWords, wordsFromTake } from "./speech";
import { contrast, paletteFor, themeForPreset, withColors } from "./theme";
import { buildGraphicsTimeline } from "./timeline";

const theme = themeForPreset(presetById("bold") ?? null);

/** Half a second a word. */
const timed = (text: string): TimedWord[] =>
  text.split(" ").map((word, index) => ({ text: word, start: index * 0.5, end: index * 0.5 + 0.4 }));

const plan = (text: string, scenes: SuggestedScene[], script = "") => {
  const words = timed(text);
  return enforceScenes({ words, scenes, seconds: words.length * 0.5, theme, script });
};

test("a price covers each started half minute", () => {
  assert.equal(voicedGraphicsCredits(2), 50);
  assert.equal(voicedGraphicsCredits(30), 50);
  assert.equal(voicedGraphicsCredits(31), 60);
  assert.equal(voicedGraphicsCredits(120), 80);
});

test("a request without a source keeps the brief unless it brings a recording", () => {
  assert.equal(graphicsSourceFor(undefined, false), "brief");
  assert.equal(graphicsSourceFor(undefined, true), "recording");
  assert.equal(graphicsSourceFor("script", true), "script");
  assert.equal(isVoicedGraphicsJob({ mode: "motion-graphics", model: GRAPHICS_MODEL }), true);
  assert.equal(isVoicedGraphicsJob({ mode: "motion-graphics", model: "anthropic/claude-opus-5.5" }), false);
});

test("spelled-out numbers count as said", () => {
  const said = spokenNumbers("Forty three percent of two million people waited a hundred days in 2026.");
  for (const number of ["43", "2000000", "100", "2026"]) assert.ok(said.has(number), number);
  assert.ok(!said.has("99"));
});

test("scenes run back to back over the whole voice", () => {
  const scenes = plan("one two three four five six seven eight nine ten", [
    { from: 6, elements: [{ kind: "text", at: 6, text: "seven eight" }] },
    { from: 2, elements: [{ kind: "text", at: 2, text: "three" }] },
  ]);
  assert.equal(scenes[0]!.from, 0);
  assert.equal(scenes[0]!.from + scenes[0]!.frames, scenes[1]!.from);
  assert.equal(scenes[1]!.from + scenes[1]!.frames, 5 * FPS);
  assert.equal(scenes[1]!.graphic.last, true);
});

test("a number nobody said is never shown", () => {
  const [scene] = plan("we grew by 40 percent this year", [
    {
      from: 0,
      elements: [
        { kind: "number", at: 0, value: "99%", label: "made up" },
        { kind: "ring", at: 3, value: "40%", label: "growth" },
        { kind: "text", at: 0, text: "Up 3x" },
      ],
    },
  ]);
  assert.deepEqual(scene!.graphic.elements.map((element) => element.kind), ["ring"]);
});

test("a scene with nothing left shows its own words", () => {
  const [scene] = plan("nobody told them", [{ from: 0, elements: [{ kind: "number", at: 0, value: "12" }] }]);
  assert.equal(graphicText(scene!.graphic), "nobody told them");
});

test("kinetic text lands on the words as they are said", () => {
  const [scene] = plan("so most people quit early", [{ from: 0, elements: [{ kind: "text", at: 1, text: "Most people quit", motion: "words" }] }]);
  const at = scene!.graphic.elements[0]!.words!.map((word) => word.at);
  assert.ok(at[1]! - at[0]! > 10 && at[2]! - at[1]! > 10);
});

test("every element fits the safe area in each shape", () => {
  const [scene] = plan("pick one topic post every day reply to everyone always", [
    {
      from: 0,
      layout: "split",
      elements: [
        { kind: "text", at: 0, text: "An unreasonably long headline that will not fit anywhere at its full size", size: "hero" },
        { kind: "steps", at: 0, parts: ["Pick one topic", "Post every day", "Reply to everyone"].map((label, index) => ({ label, at: index * 3 })) },
        { kind: "icon", at: 0, icon: "target", label: "Focus" },
      ],
    },
  ]);
  for (const [width, height] of [[1080, 1920], [1080, 1080], [1920, 1080]] as const) {
    const box = safeBox({ width, height });
    for (const column of fitScene(scene!.graphic.elements, "split", { width, height }, theme)) {
      assert.ok(column.x >= box.x - 1 && column.x + column.width <= box.x + box.width + 1);
    }
  }
  const small = fitType("one two three four five six seven", { base: 176, maxLines: 2, width: 600, font: "Montserrat" });
  assert.ok(small.size < 176 && small.lines <= 2);
});

test("text stays readable on every tone of every look", () => {
  for (const id of ["bold", "minimal", "editorial"]) {
    const look = themeForPreset(presetById(id) ?? null);
    for (const tone of ["base", "accent", "invert"] as const) {
      const palette = paletteFor(look, tone);
      assert.ok(contrast(palette.ink, palette.background) >= 4.5, `${id} ${tone}`);
    }
  }
});

test("the timeline is one the editor accepts", () => {
  const scenes = plan("one two three four", [{ from: 0, elements: [{ kind: "text", at: 0, text: "one two" }] }]);
  const timeline = buildGraphicsTimeline({ jobId: "11111111-1111-4111-8111-111111111111", format: "9:16", scenes, seconds: 2 });
  assert.ok(TimelineSchema.safeParse(timeline).success);
});

test("new words keep the timing of the ones they replace", () => {
  const element = { kind: "text" as const, at: 0, words: [{ text: "Old", at: 0 }, { text: "words", at: 12, strong: true }] };
  assert.deepEqual(retextElement(element, "Brand new words").words, [
    { text: "Brand", at: 0 },
    { text: "new", at: 12, strong: true },
    { text: "words", at: 12 },
  ]);
  assert.equal(retextElement(element, "  "), element);
});

test("brackets are notes on the words they follow, not speech", () => {
  const lines = spokenLines(parseScript("Most people quit.\nThe rest post daily. [a calendar]\n[pause 1s]\nStart today."));
  assert.deepEqual(lines.map((line) => line.say), ["Most people quit.", "The rest post daily.", "Start today."]);
  assert.equal(lines[1]!.after, 1);
  assert.deepEqual(notesByWord(lines), [{ at: 3, note: "a calendar" }]);
});

test("a silence held after a line moves every word behind it", () => {
  const lines = [{ say: "Hi there", after: 1 }, { say: "Go", after: 0 }];
  const { text, ranges } = skitVoiceText(lines);
  const characters = [...text];
  const times = { characters, starts: characters.map((_, index) => index * 0.1), ends: characters.map((_, index) => index * 0.1 + 0.1) };
  const words = wordsFromTake(text, ranges, times, lines);
  assert.deepEqual(words?.map((word) => word.text), ["Hi", "there", "Go"]);
  assert.equal(words![0]!.start, 0);
  assert.ok(Math.abs(words![2]!.start - (ranges[1]![0] * 0.1 + 1)) < 0.001);
  assert.equal(wordsFromTake(`${text}!`, ranges, times, lines), null);
});

test("words without timings are spread inside their stretch", () => {
  const words = spreadWords("a longer line", 2, 3);
  assert.equal(words[0]!.start, 2);
  assert.ok(words.at(-1)!.end <= 5);
});

test("asked-for animations and effects reach the scene, and unknown ones are left out", () => {
  const [scene] = plan("we won the whole thing today", [
    {
      from: 0,
      effect: "confetti",
      effectAt: 4,
      exit: "zoom",
      elements: [
        { kind: "icon", at: 0, icon: "trophy", arrive: "drop", idle: "spin" },
        { kind: "text", at: 0, text: "we won", motion: "slam", arrive: "auto", idle: "spin" },
        { kind: "text", at: 2, text: "the whole thing", arrive: "explode", idle: "none" },
      ],
    },
  ]);
  const { graphic } = scene!;
  assert.equal(graphic.effect, "confetti");
  assert.equal(graphic.effectAt, 4 * 0.5 * FPS - 4);
  assert.equal(graphic.exit, "zoom");
  assert.equal(graphic.elements[0]!.arrive, "drop");
  assert.equal(graphic.elements[0]!.idle, "spin");
  // Text can't turn right round and stay readable.
  assert.equal(graphic.elements[1]!.idle, "sway");
  assert.ok(graphic.elements[1]!.words![1]!.at > graphic.elements[1]!.words![0]!.at);
  assert.equal(graphic.elements[1]!.arrive, undefined);
  assert.equal(graphic.elements[2]!.arrive, undefined);
});

test("a short scene that joins the one before it brings its effect along", () => {
  const scenes = plan("this is the very last word", [
    { from: 0, effect: "none", elements: [{ kind: "text", at: 0, text: "this is" }] },
    { from: 5, effect: "confetti", effectAt: 5, elements: [{ kind: "text", at: 5, text: "word" }] },
  ]);
  assert.equal(scenes.length, 1);
  assert.equal(scenes[0]!.graphic.effect, "confetti");
});

test("asked-for colors are used and stay readable, and a bad one is ignored", () => {
  for (const background of ["#0B3D2E", "#FFE9D6", "#808080", "#FF0000"]) {
    const asked = withColors(theme, { background, accent: "#FF7A00" });
    for (const tone of ["base", "accent", "invert"] as const) {
      const palette = paletteFor(asked, tone);
      assert.ok(contrast(palette.ink, palette.background) >= 3, `${background} ${tone}`);
    }
  }
  assert.deepEqual(withColors(theme, { background: "green", accent: "" }), theme);
});
