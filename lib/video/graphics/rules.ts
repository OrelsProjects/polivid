import type { TimedWord } from "../captions";
import { FPS } from "../schema";
import {
  GRAPHIC_ARRIVALS,
  GRAPHIC_BACKDROPS,
  GRAPHIC_CAMERAS,
  GRAPHIC_EFFECTS,
  GRAPHIC_ENTERS,
  GRAPHIC_EXITS,
  GRAPHIC_IDLES,
  GRAPHIC_KINDS,
  GRAPHIC_LAYOUTS,
  GRAPHIC_TONES,
  isGraphicIcon,
  landsByWord,
  TEXT_MARKS,
  TEXT_MOTIONS,
  TEXT_SIZES,
  type Graphic,
  type GraphicElement,
  type GraphicPart,
  type GraphicTheme,
  type GraphicWord,
} from "./graphic";

/** What the designer hands back: words are named by their number in the numbered script. */
export interface SuggestedPart {
  label: string;
  value?: string | null;
  icon?: string | null;
  at: number;
}

export interface SuggestedElement {
  kind: string;
  at: number;
  text?: string | null;
  size?: string | null;
  motion?: string | null;
  mark?: string | null;
  strong?: string | null;
  strikeAt?: number | null;
  arrive?: string | null;
  idle?: string | null;
  icon?: string | null;
  value?: string | null;
  label?: string | null;
  parts?: readonly SuggestedPart[] | null;
}

export interface SuggestedScene {
  from: number;
  layout?: string;
  tone?: string;
  backdrop?: string;
  enter?: string;
  camera?: string;
  exit?: string;
  effect?: string;
  effectAt?: number | null;
  elements: readonly SuggestedElement[];
}

/** One scene placed on the voice, in frames from the start of the video. */
export interface PlannedScene {
  from: number;
  frames: number;
  /** The words said while it is up. */
  say: string;
  graphic: Graphic;
}

const MAX_ELEMENTS = 4;
const MAX_PARTS = 5;
/** A scene shorter than this only flashes by, so it joins the one before it. */
const MIN_SCENE_SECONDS = 1;
/** Movement starts a little before its word, so it lands on it. */
const LEAD_FRAMES = 4;
/** Something has to be on screen this soon after a scene starts. */
const FIRST_ELEMENT_FRAMES = 10;
/** The last thing to appear stays up at least this long. */
const HOLD_FRAMES = 12;

const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;

/** One of the options, or nothing when the designer left it at the default. */
const maybe = <T extends string>(value: unknown, options: readonly T[]): T | undefined => options.find((option) => option === value);

/** Two scenes that became one keep whichever effect was asked for. */
const joined = (before: SuggestedScene, after: SuggestedScene): SuggestedScene => ({
  ...before,
  ...(maybe(before.effect, GRAPHIC_EFFECTS) ? {} : { effect: after.effect, effectAt: after.effectAt }),
  exit: after.exit ?? before.exit,
  elements: [...before.elements, ...after.elements],
});

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: Record<string, number> = { hundred: 100, thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };

const numbersIn = (text: string) =>
  (text.match(/\d[\d,.]*/g) ?? []).map((value) => value.replace(/,/g, "").replace(/\.+$/, ""));

/**
 * Every number the person said, as digits. A transcript may spell a number out, so "forty three
 * percent" allows 43, and "two million" allows 2 and 2000000.
 */
export const spokenNumbers = (text: string): Set<string> => {
  const found = new Set(numbersIn(text));
  let total = 0;
  let current = 0;
  let open = false;
  const close = () => {
    if (open) found.add(String(total + current));
    total = 0;
    current = 0;
    open = false;
  };
  for (const raw of text.toLowerCase().split(/[\s-]+/)) {
    const word = raw.replace(/[^a-z]/g, "");
    const small = SMALL.indexOf(word);
    const tens = TENS.indexOf(word);
    if (small >= 0 || tens >= 0) {
      const value = small >= 0 ? small : (tens + 2) * 10;
      // "Twenty twenty six" is a list of numbers, not a sum.
      if (open && !(current % 100 === 0 || (current % 10 === 0 && current % 100 >= 20 && value > 0 && value < 10))) close();
      found.add(String(value));
      current += value;
      open = true;
    } else if (SCALES[word]) {
      const scale = SCALES[word];
      // "A hundred" and "a million" say the number without a one.
      if (!open) current = 1;
      open = true;
      found.add(String(total + current));
      if (scale === 100) current *= 100;
      else {
        total += Math.max(1, current) * scale;
        current = 0;
      }
    } else if (!(open && word === "and")) close();
    // A comma or full stop ends a number.
    if (/[.,;:!?]$/.test(raw)) close();
  }
  close();
  return found;
};

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}%$€£]/gu, "");

const figure = (value: string) => Number(value.replace(/[^\d.-]/g, ""));
/** What is left of a figure without its digits, such as "%" or "$k", to tell whether figures compare. */
const unit = (value: string) => value.replace(/[\d.,\s-]/g, "").toLowerCase();

/**
 * Turns the designer's scenes into ones that can be drawn. It keeps every scene inside the voice,
 * moves each element to the word it names, times kinetic text word by word where the words are the
 * ones being said, and drops any number the person didn't say. A scene left empty shows its own
 * words instead.
 */
export const enforceScenes = (input: {
  words: readonly TimedWord[];
  scenes: readonly SuggestedScene[];
  seconds: number;
  theme: GraphicTheme;
  /** What the person wrote or said. Only its numbers may be shown. */
  script: string;
}): PlannedScene[] => {
  const { words } = input;
  if (words.length === 0) return [];
  const allowed = spokenNumbers(`${input.script} ${words.map((word) => word.text).join(" ")}`);
  const said = (text: string) => numbersIn(text).every((number) => allowed.has(number));
  const total = Math.max(1, Math.round(input.seconds * FPS));
  const wordIndex = (value: unknown, low: number, high: number) =>
    Math.min(high, Math.max(low, typeof value === "number" && Number.isFinite(value) ? Math.round(value) : low));
  const startOf = (index: number) => (index === 0 ? 0 : Math.min(total - 1, Math.max(0, Math.round(words[index]!.start * FPS) - LEAD_FRAMES)));

  // Scenes in order, back to back from the first word, with the ones too short to see folded in.
  const sorted = input.scenes
    .map((scene) => ({ ...scene, from: wordIndex(scene.from, 0, words.length - 1) }))
    .sort((left, right) => left.from - right.from);
  const merged: SuggestedScene[] = [];
  for (const scene of sorted) {
    const before = merged.at(-1);
    if (before && startOf(scene.from) - startOf(before.from) < MIN_SCENE_SECONDS * FPS) {
      merged[merged.length - 1] = joined(before, scene);
    } else merged.push(before ? scene : { ...scene, from: 0 });
  }
  if (merged.length > 1 && total - startOf(merged.at(-1)!.from) < MIN_SCENE_SECONDS * FPS) {
    const tail = merged.pop()!;
    const before = merged.pop()!;
    merged.push(joined(before, tail));
  }
  if (merged.length === 0) merged.push({ from: 0, elements: [] });

  return merged.map((scene, sceneIndex): PlannedScene => {
    const first = scene.from;
    const last = (merged[sceneIndex + 1]?.from ?? words.length) - 1;
    const from = startOf(first);
    const end = sceneIndex === merged.length - 1 ? total : startOf(last + 1);
    const frames = Math.max(1, end - from);
    const latest = Math.max(0, frames - HOLD_FRAMES);
    const timeOf = (word: unknown) =>
      Math.min(latest, Math.max(0, Math.round(words[wordIndex(word, first, last)]!.start * FPS) - LEAD_FRAMES - from));

    const textWords = (text: string, at: unknown, motion: string, strong: string): GraphicWord[] => {
      const tokens = text.split(" ").filter(Boolean).slice(0, 40);
      const stressed = strong.split(" ").map(bare).filter(Boolean);
      const run = stressed.length ? tokens.findIndex((_, index) => stressed.every((word, offset) => bare(tokens[index + offset] ?? "") === word)) : -1;
      let cursor = wordIndex(at, first, last);
      let time = timeOf(at);
      return tokens.map((token, index) => {
        if (landsByWord(motion) && bare(token)) {
          // The next few spoken words only: a word that comes back much later is a different moment.
          const match = words.findIndex((word, spoken) => spoken >= cursor && spoken <= Math.min(last, cursor + 6) && bare(word.text) === bare(token));
          if (match >= 0) {
            time = Math.max(time, timeOf(match));
            cursor = match + 1;
          } else if (index > 0) time = Math.min(latest, time + 3);
        }
        return { text: token, at: time, ...(run >= 0 && index >= run && index < run + stressed.length ? { strong: true } : {}) };
      });
    };

    const element = (raw: SuggestedElement): GraphicElement | null => {
      const drawn = shape(raw);
      if (!drawn) return null;
      const arrive = maybe(raw.arrive, GRAPHIC_ARRIVALS);
      const asked = maybe(raw.idle, GRAPHIC_IDLES);
      // Only an icon can turn all the way round and still be read.
      const idle = asked === "spin" && drawn.kind !== "icon" ? "sway" : asked;
      return { ...drawn, ...(arrive ? { arrive } : {}), ...(idle ? { idle } : {}) };
    };

    const shape = (raw: SuggestedElement): GraphicElement | null => {
      const kind = pick(raw.kind, GRAPHIC_KINDS, "text");
      const at = timeOf(raw.at);
      const labelText = clean(raw.label, 60);
      const label = labelText && said(labelText) ? { label: labelText } : {};
      const value = clean(raw.value, 16);
      const icon = isGraphicIcon(raw.icon) ? raw.icon : undefined;
      if (kind === "text") {
        const text = clean(raw.text, 160);
        if (!text || !said(text)) return null;
        const motion = pick(raw.motion, TEXT_MOTIONS, "words");
        const asked = pick(raw.size, TEXT_SIZES, "title");
        const size = asked === "hero" && text.length > 32 ? "title" : text.length > 84 ? "body" : asked;
        const list = textWords(text, raw.at, motion, clean(raw.strong, 80));
        const strike = typeof raw.strikeAt === "number" ? Math.max(timeOf(raw.strikeAt), list.at(-1)!.at + 6) : null;
        return {
          kind,
          at: list[0]!.at,
          words: list,
          size,
          motion,
          mark: list.some((word) => word.strong) ? pick(raw.mark, TEXT_MARKS, "color") : "none",
          ...(strike !== null && strike <= latest ? { strikeAt: strike } : {}),
        };
      }
      if (kind === "icon") return icon ? { kind, at, icon, ...label } : null;
      if (kind === "number" || kind === "ring") {
        if (!/\d/.test(value) || !said(value)) return null;
        const share = figure(value);
        const percent = value.includes("%") && share >= 0 && share <= 100;
        return { kind: kind === "ring" && !percent ? "number" : kind, at, value, ...label };
      }
      let earliest = at;
      const parts = (raw.parts ?? []).slice(0, MAX_PARTS).flatMap((part): GraphicPart[] => {
        const text = clean(part.label, 60);
        if (!text || !said(text)) return [];
        const shown = clean(part.value, 16);
        // Parts come in one after another, never all in one frame.
        const time = Math.min(latest, Math.max(earliest, timeOf(part.at)));
        earliest = time + 5;
        return [
          {
            label: text,
            at: time,
            ...(/\d/.test(shown) && said(shown) ? { value: shown } : {}),
            ...(isGraphicIcon(part.icon) ? { icon: part.icon } : {}),
          },
        ];
      });
      if (parts.length === 0) return null;
      const start = parts[0]!.at;
      if (kind === "bars") {
        const comparable =
          parts.length >= 2 &&
          parts.every((part) => part.value && Number.isFinite(figure(part.value)) && figure(part.value) >= 0) &&
          new Set(parts.map((part) => unit(part.value!))).size === 1;
        return { kind: comparable ? "bars" : "list", at: start, parts };
      }
      if (kind === "compare") return parts.length >= 2 ? { kind, at: start, parts: parts.slice(0, 2) } : { kind: "list", at: start, parts };
      return { kind, at: start, parts };
    };

    const say = words.slice(first, last + 1).map((word) => word.text).join(" ");
    const elements = scene.elements
      .map(element)
      .filter((item): item is GraphicElement => item !== null)
      .slice(0, MAX_ELEMENTS);
    if (elements.length === 0) {
      const text = words.slice(first, Math.min(last + 1, first + 7)).map((word) => word.text).join(" ");
      elements.push({ kind: "text", at: 0, words: textWords(text, first, "words", ""), size: "title", motion: "words", mark: "none" });
    }
    // An empty screen reads as a mistake, so the first thing to appear does it right away.
    const opening = elements.reduce((lead, item) => (item.at < lead.at ? item : lead));
    if (opening.at > FIRST_ELEMENT_FRAMES) {
      opening.at = 0;
      if (opening.words?.[0]) opening.words[0] = { ...opening.words[0], at: 0 };
      if (opening.parts?.[0]) opening.parts[0] = { ...opening.parts[0], at: 0 };
    }
    const before = merged[sceneIndex - 1];
    const exit = maybe(scene.exit, GRAPHIC_EXITS);
    const effect = maybe(scene.effect, GRAPHIC_EFFECTS);
    return {
      from,
      frames,
      say,
      graphic: {
        layout: pick(scene.layout, GRAPHIC_LAYOUTS, "center"),
        tone: pick(scene.tone, GRAPHIC_TONES, "base"),
        ...(before ? { fromTone: pick(before.tone, GRAPHIC_TONES, "base") } : {}),
        backdrop: pick(scene.backdrop, GRAPHIC_BACKDROPS, "plain"),
        enter: before ? pick(scene.enter, GRAPHIC_ENTERS, "cut") : "cut",
        camera: pick(scene.camera, GRAPHIC_CAMERAS, "push"),
        ...(exit ? { exit } : {}),
        ...(effect ? { effect, effectAt: timeOf(scene.effectAt) } : {}),
        frames,
        ...(sceneIndex === merged.length - 1 ? { last: true } : {}),
        theme: input.theme,
        elements,
      },
    };
  });
};
