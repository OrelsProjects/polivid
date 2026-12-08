import assert from "node:assert/strict";
import test from "node:test";
import { beatCutTimes } from "@/lib/video/skit-voice";
import { hasNiqqud, keepIfOnlyNiqqud, needsNiqqud, stripNiqqud, timesWithoutNiqqud } from "./niqqud-text";

const PLAIN = "זה בלתי נתפס!";
const POINTED = "זֶה בִּלְתִּי נִתְפָּס!";

test("only unpointed Hebrew is sent to be pointed", () => {
  assert.equal(needsNiqqud(PLAIN), true);
  assert.equal(needsNiqqud(POINTED), false);
  assert.equal(needsNiqqud("Hello there"), false);
  assert.equal(hasNiqqud(POINTED), true);
  assert.equal(stripNiqqud(POINTED), PLAIN);
  // Maqaf is punctuation, not a vowel, and stays.
  assert.equal(stripNiqqud("בֵּית־סֵפֶר"), "בית־ספר");
});

test("a pointed answer is used only when the vowels are all that changed", () => {
  assert.equal(keepIfOnlyNiqqud(PLAIN, POINTED), POINTED);
  assert.equal(keepIfOnlyNiqqud(PLAIN, "זֶה בִּלְתִּי נִתְפָּס"), PLAIN, "dropped the !");
  assert.equal(keepIfOnlyNiqqud(PLAIN, "זֶה מַמָּשׁ נִתְפָּס!"), PLAIN, "changed a word");
  assert.equal(keepIfOnlyNiqqud(PLAIN, ""), PLAIN);
  assert.equal(keepIfOnlyNiqqud(PLAIN, null), PLAIN);
});

test("timings of pointed speech map back onto the written text, whether marks come alone or with their letter", () => {
  const alone = Array.from(POINTED);
  const separate = { characters: alone, starts: alone.map((_, i) => i / 10), ends: alone.map((_, i) => (i + 1) / 10) };
  const mapped = timesWithoutNiqqud(separate);
  assert.equal(mapped.characters.join(""), PLAIN);
  assert.equal(mapped.characters.length, PLAIN.length);

  const grouped = { characters: ["זֶ", "ה", " "], starts: [0, 0.2, 0.3], ends: [0.2, 0.3, 0.4] };
  assert.deepEqual(timesWithoutNiqqud(grouped), { characters: ["ז", "ה", " "], starts: [0, 0.2, 0.3], ends: [0.2, 0.3, 0.4] });

  const cuts = beatCutTimes(PLAIN, [[0, 2], [3, PLAIN.length]], mapped, 2);
  assert.equal(cuts?.length, 3, "skit cuts still line up with the written words: start, one cut, end");
});
