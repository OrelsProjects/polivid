import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { hasOpenRouterKey, MODEL, openrouter } from "@/lib/ai/openrouter";
import { keepIfOnlyNiqqud, needsNiqqud } from "./niqqud-text";

const INSTRUCTIONS = [
  "You add full niqqud (Hebrew vowel points) to text that a text-to-speech voice will read aloud in modern Israeli Hebrew.",
  "Point every Hebrew word the way an Israeli would say it in this context, including slang, names and loanwords.",
  "Only add vowel marks. Never change, add, remove or reorder any letter, space, punctuation mark, emoji, number or non-Hebrew word.",
  "Return the whole text, pointed.",
].join("\n");

const cache = new Map<string, string>();
const MAX_CACHED = 500;

/**
 * Hebrew without vowels is ambiguous, so the voice guesses how words sound. This points it first.
 * Text that isn't Hebrew, or is already pointed, is returned as it is, and so is any answer that
 * changed more than the vowels. It never throws: speech goes ahead with the original text.
 */
export const pointHebrew = async (text: string) => {
  if (!needsNiqqud(text) || !hasOpenRouterKey()) return text;
  const cached = cache.get(text);
  if (cached) return cached;
  try {
    const result = await generateText({
      model: openrouter().chat(MODEL),
      instructions: INSTRUCTIONS,
      prompt: text,
      output: Output.object({ schema: z.object({ pointed: z.string() }), name: "pointedText" }),
      abortSignal: AbortSignal.timeout(30_000),
    });
    const pointed = keepIfOnlyNiqqud(text, result.output.pointed);
    if (pointed === text) console.error("The pointed Hebrew changed more than its vowels. Speaking it unpointed.");
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
    cache.set(text, pointed);
    return pointed;
  } catch (error) {
    console.error("Could not add vowels to the Hebrew. Speaking it unpointed.", error);
    return text;
  }
};
