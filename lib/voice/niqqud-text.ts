/** Hebrew vowel points and cantillation marks. Hebrew punctuation (maqaf, paseq, sof pasuq) is not included. */
const NIQQUD = /[֑-ׇֽֿׁׂׅׄ]/g;

export const stripNiqqud = (text: string) => text.replace(NIQQUD, "");

export const hasNiqqud = (text: string) => stripNiqqud(text) !== text;

/** True when the text has Hebrew letters and none of them are pointed yet. */
export const needsNiqqud = (text: string) => /[א-ת]/.test(text) && !hasNiqqud(text);

/** The pointed text, only if the only change is vowel marks. Anything else gives back the original. */
export const keepIfOnlyNiqqud = (original: string, pointed: string | null | undefined) =>
  pointed && pointed !== original && stripNiqqud(pointed) === original ? pointed : original;

/**
 * Character timings for pointed speech, mapped back to the unpointed text: marks are dropped, and an
 * entry that holds a letter with its marks becomes one entry per letter, at the same times.
 */
export const timesWithoutNiqqud = (times: { characters: string[]; starts: number[]; ends: number[] }) => {
  const characters: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  for (const [index, entry] of times.characters.entries()) {
    for (const character of Array.from(stripNiqqud(entry))) {
      characters.push(character);
      starts.push(times.starts[index]!);
      ends.push(times.ends[index]!);
    }
  }
  return { characters, starts, ends };
};
