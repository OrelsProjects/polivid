import type { TimedWord } from "../captions";
import type { ScriptRun } from "../script-markup";
import type { CharacterTimes } from "../skit-voice";

/** One stretch of the script: its words, what to show with them, and the silence after it. */
export interface SpokenLine {
  say: string;
  note: string;
  after: number;
}

export const spokenLines = (runs: readonly ScriptRun[]): SpokenLine[] =>
  runs.map((run) => ({ say: run.say.trim(), note: run.show, after: Math.max(0, run.pause) })).filter((line) => line.say);

const round = (value: number) => Number(value.toFixed(3));

/**
 * When each word of a take is said. `ranges` is where each line sits in the spoken text, and every
 * word after a line moves by the silence held after that line. Null when the timings don't match.
 */
export const wordsFromTake = (
  text: string,
  ranges: readonly [number, number][],
  times: CharacterTimes,
  lines: readonly { after: number }[],
): TimedWord[] | null => {
  if (times.characters.length !== text.length || times.characters.join("") !== text) return null;
  const words: TimedWord[] = [];
  let held = 0;
  for (const [index, [from, to]] of ranges.entries()) {
    for (const match of text.slice(from, to).matchAll(/\S+/g)) {
      const start = times.starts[from + match.index];
      const end = times.ends[from + match.index + match[0].length - 1];
      if (start === undefined || end === undefined || !Number.isFinite(start) || !Number.isFinite(end)) return null;
      words.push({ text: match[0], start: round(start + held), end: round(Math.max(start, end) + held) });
    }
    held += Math.max(0, lines[index]?.after ?? 0);
  }
  return words.length > 0 ? words : null;
};

/** Words spread over a stretch of time by their length, for a voice that came back without timings. */
export const spreadWords = (text: string, from: number, seconds: number): TimedWord[] => {
  const tokens = text.split(/\s+/).filter(Boolean);
  const total = tokens.reduce((sum, token) => sum + token.length + 2, 0);
  let at = from;
  return tokens.map((token) => {
    const length = (seconds * (token.length + 2)) / total;
    const word = { text: token, start: round(at), end: round(at + length * 0.95) };
    at += length;
    return word;
  });
};

/** Which word each picture note starts on. */
export const notesByWord = (lines: readonly SpokenLine[]) => {
  let word = 0;
  return lines.flatMap((line) => {
    const at = word;
    word += line.say.split(/\s+/).filter(Boolean).length;
    return line.note ? [{ at, note: line.note }] : [];
  });
};
