import type { GraphicElement, GraphicLayout, GraphicTextSize } from "./graphic";

/**
 * Sizes a scene's elements so nothing runs off the frame. Type is measured with an average letter
 * width per font instead of in the browser, so the preview and the render always agree.
 */
export interface Frame {
  width: number;
  height: number;
}

/** The part of the frame graphics stay inside. Vertical video leaves room for the app's buttons and captions. */
export const safeBox = ({ width, height }: Frame) => {
  const vertical = height > width;
  const x = width > height ? width * 0.09 : width * 0.083;
  const top = vertical ? height * 0.13 : height * 0.1;
  const bottom = vertical ? height * 0.2 : height * 0.1;
  return { x, y: top, width: width - x * 2, height: height - top - bottom };
};

const LETTER_WIDTH: Record<string, number> = { Montserrat: 0.72, Poppins: 0.64, Lexend: 0.62, "Playfair Display": 0.56 };
const DEFAULT_LETTER_WIDTH = 0.68;
const letterWidth = (font: string) => LETTER_WIDTH[font] ?? DEFAULT_LETTER_WIDTH;

export const LINE_HEIGHT = 1.12;
const SMALLEST_TYPE = 24;

const TEXT_BASE: Record<GraphicTextSize, { size: number; lines: number }> = {
  hero: { size: 176, lines: 3 },
  title: { size: 108, lines: 4 },
  body: { size: 64, lines: 5 },
};

/** Lines the words wrap to at one size, or null when a single word is wider than the box. */
const wrap = (words: readonly string[], size: number, width: number, letter: number) => {
  let lines = 1;
  let used = 0;
  for (const word of words) {
    const length = word.length * size * letter;
    if (length > width) return null;
    const next = used === 0 ? length : used + size * 0.28 + length;
    if (next > width) {
      lines += 1;
      used = length;
    } else used = next;
  }
  return lines;
};

/** The largest size, up to `base`, at which the words fit the width in at most `maxLines`. */
export const fitType = (text: string, options: { base: number; maxLines: number; width: number; font: string }) => {
  const words = text.split(/\s+/).filter(Boolean);
  const letter = letterWidth(options.font);
  for (let size = options.base; size > SMALLEST_TYPE; size -= 2) {
    const lines = wrap(words, size, options.width, letter);
    if (lines !== null && lines <= options.maxLines) return { size, lines };
  }
  return { size: SMALLEST_TYPE, lines: wrap(words, SMALLEST_TYPE, options.width, letter) ?? words.length };
};

export const ICON_SIZE = 250;
export const RING_SIZE = 400;
export const FIGURE_SIZE = 240;
export const LABEL_SIZE = 50;
export const PART_GAP = 26;
export const STACK_GAP = 58;
export const CARD_PADDING = 34;

export interface FittedElement {
  /** Size of the main type: the text, the figure, or each part's label. */
  type: number;
  /** Size of the line under it. */
  label: number;
  /** Height of one part, for elements that have them. */
  part: number;
  /** Parts sit side by side instead of stacked. */
  row: boolean;
  /** How much larger than usual the parts are drawn, on frames with height to spare. */
  boost: number;
  height: number;
}

const labelUnder = (label: string | undefined, width: number, font: string) => {
  if (!label) return { size: LABEL_SIZE, height: 0 };
  const fitted = fitType(label, { base: LABEL_SIZE, maxLines: 2, width, font });
  return { size: fitted.size, height: fitted.lines * fitted.size * 1.25 + 18 };
};

export const fitElement = (element: GraphicElement, width: number, fonts: { display: string; body: string }, boost = 1): FittedElement => {
  const label = labelUnder(element.label, width, fonts.body);
  const parts = element.parts ?? [];
  const smallest = (inner: number, base: number, maxLines: number) => {
    const fitted = parts.map((part) => fitType(part.label, { base, maxLines, width: inner, font: fonts.body }));
    const size = Math.min(base, ...fitted.map((item) => item.size));
    // The parts share one size, so their lines are counted again at it.
    const lines = Math.max(1, ...parts.map((part) => fitType(part.label, { base: size, maxLines, width: inner, font: fonts.body }).lines));
    return { size, lines };
  };
  switch (element.kind) {
    case "text": {
      const base = TEXT_BASE[element.size ?? "title"];
      const fitted = fitType((element.words ?? []).map((word) => word.text).join(" "), {
        base: base.size,
        maxLines: base.lines,
        width: width * 0.98,
        font: fonts.display,
      });
      return { type: fitted.size, label: 0, part: 0, row: false, boost: 1, height: fitted.lines * fitted.size * LINE_HEIGHT };
    }
    case "icon":
      return { type: ICON_SIZE, label: label.size, part: 0, row: false, boost: 1, height: ICON_SIZE + label.height };
    case "number": {
      const figure = fitType(element.value ?? "0", { base: FIGURE_SIZE, maxLines: 1, width, font: fonts.display });
      return { type: figure.size, label: label.size, part: 0, row: false, boost: 1, height: figure.size * 1.05 + label.height };
    }
    case "ring":
      return { type: RING_SIZE * 0.26, label: label.size, part: 0, row: false, boost: 1, height: RING_SIZE + label.height };
    case "bars": {
      const { size, lines } = smallest(width * 0.7, 46 * boost, 1);
      const part = lines * size * 1.2 + (14 + 44) * boost;
      return { type: size, label: 0, part, row: false, boost, height: parts.length * part + (parts.length - 1) * PART_GAP * boost };
    }
    case "list": {
      const { size, lines } = smallest(width - 110 * boost, 58 * boost, 2);
      const part = Math.max(76 * boost, lines * size * 1.2);
      return { type: size, label: 0, part, row: false, boost, height: parts.length * part + (parts.length - 1) * PART_GAP * boost };
    }
    case "steps":
    case "compare": {
      const row = element.kind === "compare" || width > 1200;
      if (row) {
        const inner = (width - PART_GAP * 2.6 * (parts.length - 1)) / Math.max(1, parts.length) - CARD_PADDING * 2;
        const { size, lines } = smallest(inner, 54, 3);
        const figures = parts.some((part) => part.value) ? 100 : 0;
        const icons = parts.some((part) => part.icon) ? 120 : 0;
        const part = CARD_PADDING * 2 + icons + figures + lines * size * 1.2;
        return { type: size, label: 0, part, row, boost: 1, height: part };
      }
      const { size, lines } = smallest(width - (190 + CARD_PADDING) * boost, 54 * boost, 2);
      const part = Math.max(128 * boost, CARD_PADDING * 1.4 * boost + lines * size * 1.2);
      return { type: size, label: 0, part, row, boost, height: parts.length * part + (parts.length - 1) * PART_GAP * boost };
    }
  }
};

export interface FittedColumn {
  x: number;
  width: number;
  /** Shrinks the whole column when its elements are taller than the box. */
  scale: number;
  elements: { index: number; fit: FittedElement }[];
}

/** Places a scene's elements in one column, or two in a split on a wide frame. */
export const fitScene = (
  elements: readonly GraphicElement[],
  layout: GraphicLayout,
  frame: Frame,
  fonts: { display: string; body: string },
): FittedColumn[] => {
  const box = safeBox(frame);
  const boost = frame.height > frame.width ? 1.5 : frame.height === frame.width ? 1.2 : 1;
  const column = (indexes: number[], x: number, width: number): FittedColumn => {
    const fitted = indexes.map((index) => ({ index, fit: fitElement(elements[index]!, width, fonts, boost) }));
    const height = fitted.reduce((sum, item) => sum + item.fit.height, 0) + STACK_GAP * Math.max(0, fitted.length - 1);
    return { x, width, scale: Math.min(1, box.height / Math.max(1, height)), elements: fitted };
  };
  const all = elements.map((_, index) => index);
  if (layout === "split" && frame.width > frame.height && elements.length > 1) {
    const gap = box.width * 0.07;
    const half = (box.width - gap) / 2;
    return [column([0], box.x, half), column(all.slice(1), box.x + half + gap, half)];
  }
  return [column(all, box.x, box.width)];
};
