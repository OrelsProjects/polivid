import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { openrouter } from "@/lib/ai/openrouter";
import type { TimedWord } from "../captions";
import type { VideoFormat } from "../schema";
import {
  GRAPHIC_ARRIVALS,
  GRAPHIC_BACKDROPS,
  GRAPHIC_CAMERAS,
  GRAPHIC_EFFECTS,
  GRAPHIC_ENTERS,
  GRAPHIC_EXITS,
  GRAPHIC_ICONS,
  GRAPHIC_IDLES,
  GRAPHIC_KINDS,
  GRAPHIC_LAYOUTS,
  GRAPHIC_TONES,
  TEXT_MARKS,
  TEXT_MOTIONS,
  TEXT_SIZES,
} from "./graphic";
import { GRAPHICS_MODEL } from "./options";
import type { SuggestedScene } from "./rules";
import type { AskedColors } from "./theme";

const Icon = z.enum(["none", ...GRAPHIC_ICONS]);

/**
 * Every field is always sent, with "" or 0 for "not used", because the provider limits how many
 * fields of a structured reply may be null.
 */
const DesignSchema = z.object({
  colors: z.object({ background: z.string(), accent: z.string() }),
  scenes: z.array(
    z.object({
      from: z.number().int(),
      layout: z.enum(GRAPHIC_LAYOUTS),
      tone: z.enum(GRAPHIC_TONES),
      backdrop: z.enum(GRAPHIC_BACKDROPS),
      enter: z.enum(GRAPHIC_ENTERS),
      camera: z.enum(GRAPHIC_CAMERAS),
      exit: z.enum(["auto", ...GRAPHIC_EXITS]),
      effect: z.enum(["none", ...GRAPHIC_EFFECTS]),
      effectAt: z.number().int(),
      elements: z.array(
        z.object({
          kind: z.enum(GRAPHIC_KINDS),
          at: z.number().int(),
          text: z.string(),
          size: z.enum(TEXT_SIZES),
          motion: z.enum(TEXT_MOTIONS),
          mark: z.enum(TEXT_MARKS),
          strong: z.string(),
          strikeAt: z.number().int(),
          arrive: z.enum(["auto", ...GRAPHIC_ARRIVALS]),
          idle: z.enum(["none", ...GRAPHIC_IDLES]),
          icon: Icon,
          value: z.string(),
          label: z.string(),
          parts: z.array(z.object({ label: z.string(), value: z.string(), icon: Icon, at: z.number().int() })),
        }),
      ),
    }),
  ),
});

const INSTRUCTIONS = `You are a motion designer. A voice is already recorded, and you design the full-screen motion graphics that play over it. Every word of the voice is numbered. You decide what appears, when it appears and when it leaves by naming word numbers, and the app draws and animates it.

Scenes
- Return scenes in order. A scene starts on word "from" and stays until the next scene starts, which clears the screen. The first scene starts on word 1.
- Start a new scene when the thought changes. Most scenes run 2 to 6 seconds; the time of each line is given.
- layout: center, left (aligned to the left edge), or split (the first element on the left and the rest on the right; on a vertical or square frame they stack).
- tone: base is the main background, accent fills the screen with the accent color, invert swaps text and background. Stay mostly on base and use the others for a turn or a punch line.
- backdrop: plain, grid, dots, rings or glow. enter: how the scene arrives, as cut, wipe, rise, circle, slide or split. camera: still, push (slowly in), pull (slowly out) or drift.
- exit: how the scene clears, as auto (lifts and fades), fade, drop, zoom, left or right.
- effect: a burst over the whole scene on word "effectAt": confetti, sparks, flash or shake. Use none and 0 unless the person's directions or notes ask for one.

Elements, one to three in a scene (four at most), top to bottom. "at" is the number of the word the element appears on, inside its scene. Put it on the word it illustrates.
- text: a short phrase of up to about eight words. size hero (one to four words), title or body. motion words brings each word in as it is said, slam does it with a hard hit, and wave keeps the words bobbing; for these three use the voice's own words in their order. rise, pop and type bring in the whole phrase. strong is the word or words in the text to stress, copied exactly, and mark is how: color, box, underline or none. strikeAt is the word on which a line is drawn through the text, for an idea the voice rejects, or 0.
- icon: one icon, with a label if it needs one.
- number: one figure in value, such as "$4,800" or "3x", with a label saying what it is.
- ring: one percentage in value, with a label. Use it for a share of a whole.
- bars: two to five parts, each with a label and a value in the same unit.
- steps: two to five parts in order. list: two to five parts with no order. compare: exactly two parts side by side, the second one highlighted. Each part has its own "at", so parts arrive as they are named, and may have an icon.
- Any element: arrive is how it comes in, as auto (the usual way for its kind), pop, drop, rise, from-left, from-right, zoom, spin or flip. For steps, lists, bars and compare each part comes in that way, and for a text with motion words, each word does. idle is how it keeps moving afterwards: none, float, pulse, shake, sway or spin (icons only). Leave most at auto and none.
- Set fields an element doesn't use to "", 0, "none" or an empty list.

Colors
- colors sets the background and accent of the whole video as hex codes like #1A2B3C. Give one only when the person's directions name a color, and leave "" for any they don't name.

Directions
- The person's directions and notes come first. Follow every one, on every scene it covers, even where it goes against the advice here on variety, restraint or defaults. Only the rules below on numbers and claims outrank them.
- When they describe an animation or an effect that isn't on the lists, use the closest one that is. A direction says how things look and move: never print it on screen.

Rules
- Show the idea of each line. Do not caption the voice: an icon, a figure or a diagram that explains the line is better than repeating the sentence, and the key phrase alone is better than all of it.
- Show only what the voice or the person's notes say. Never add a claim, name, brand, quote or call to action.
- Every number on screen must be said in the voice or written in the notes. Write it in digits, never rounded, converted or combined.
- Write on-screen text in the language of the voice. No emoji.
- Vary the scenes, so two in a row don't share the same elements and layout.`;

const lines = (words: readonly TimedWord[]) => {
  const out: string[] = [];
  let start = 0;
  words.forEach((word, index) => {
    const next = words[index + 1];
    const ends = !next || /[.!?…]["'”’)]*$/.test(word.text) || next.start - word.end > 0.6 || index - start >= 24;
    if (!ends) return;
    const said = words.slice(start, index + 1).map((item, offset) => `${start + offset + 1}:${item.text}`).join(" ");
    out.push(`[${words[start]!.start.toFixed(1)}s to ${word.end.toFixed(1)}s] ${said}`);
    start = index + 1;
  });
  return out.join("\n");
};

export interface DesignRequest {
  words: readonly TimedWord[];
  seconds: number;
  format: VideoFormat;
  /** What to show on given words, from the script's bracketed notes. */
  notes: readonly { at: number; note: string }[];
  /** How the person wants it to look and move, and what to show. */
  direction: string;
  /** The look they picked. */
  look: string;
}

export const designPrompt = (input: DesignRequest) =>
  [
    `Frame: ${input.format}. The voice runs ${input.seconds.toFixed(1)} seconds.`,
    input.look ? `Look: ${input.look}` : "",
    input.direction ? `The person's directions:\n${input.direction}` : "",
    input.notes.length
      ? `What to show from given words, asked for by the person:\n${input.notes.map((note) => `From word ${note.at + 1}: ${note.note}`).join("\n")}`
      : "",
    `The voice, with every word numbered:\n${lines(input.words)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

/** The reply counts words from 1, with 0 for none. The rules count from 0. */
export const scenesFromReply = (scenes: z.infer<typeof DesignSchema>["scenes"]): SuggestedScene[] =>
  scenes.map((scene) => ({
    ...scene,
    from: scene.from - 1,
    effectAt: scene.effectAt > 0 ? scene.effectAt - 1 : scene.from - 1,
    elements: scene.elements.map((element) => ({
      ...element,
      at: element.at - 1,
      strikeAt: element.strikeAt > 0 ? element.strikeAt - 1 : null,
      parts: element.parts.map((part) => ({ ...part, at: part.at - 1 })),
    })),
  }));

/**
 * Opus designs the scenes. A reply that breaks the format is asked for once more; after that the
 * job fails, because a design made without the model isn't what the person paid for.
 */
export const designScenes = async (input: DesignRequest): Promise<{ scenes: SuggestedScene[]; colors: AskedColors }> => {
  const ask = async () => {
    const result = await generateText({
      model: openrouter().chat(GRAPHICS_MODEL),
      instructions: INSTRUCTIONS,
      prompt: designPrompt(input),
      output: Output.object({ schema: DesignSchema, name: "motion_graphics" }),
    });
    const scenes = scenesFromReply(result.output.scenes);
    if (!scenes.some((scene) => scene.elements.length > 0)) throw new Error("The design came back empty.");
    return { scenes, colors: result.output.colors };
  };
  try {
    return await ask();
  } catch (error) {
    console.error("The motion graphics design failed. Asking once more.", error);
  }
  try {
    return await ask();
  } catch (error) {
    console.error("The motion graphics design failed twice.", error);
    throw new Error("Claude couldn't finish the design for this video. Try again.");
  }
};
