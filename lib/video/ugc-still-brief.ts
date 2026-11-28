import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { hasOpenRouterKey, openrouter } from "@/lib/ai/openrouter";
import {
  normalizeStillBrief,
  STILL_PICTURE_ROLES,
  stillBriefRequest,
  type StillBrief,
  type StillPictureCounts,
} from "./talking-head-request";

/** A small vision model is enough to say what a picture is for, and it answers in a few seconds. */
const BRIEF_MODEL = "anthropic/claude-haiku-5.5";

const Answer = z.object({
  pictures: z.array(
    z.object({
      picture: z.number().int().describe("The picture's number, counting from 1 in the order given."),
      role: z.enum(STILL_PICTURE_ROLES),
      shows: z.string().describe("One short sentence: what to take from this picture."),
    }),
  ),
  direction: z.string().describe("The direction rewritten for the single first frame, naming pictures as 'picture N'."),
});

/**
 * Looks at a UGC video's pictures and its direction together, before the still is drawn: says what
 * each picture is for (the character, a place, a thing, an outfit, a pose) and rewrites the
 * direction to name each picture by number and to describe only that one frame.
 *
 * `pictureUrls` are in the order the image model will get them: the character's own, then the
 * ones given with the direction, then a product photo. Returns null when it can't be done (no key,
 * or the model failed); the still is then drawn from the pictures' positions alone.
 */
export const writeStillBrief = async (
  pictureUrls: readonly string[],
  counts: StillPictureCounts,
  direction: string,
): Promise<StillBrief | null> => {
  if (!hasOpenRouterKey() || pictureUrls.length === 0) return null;
  try {
    const result = await generateText({
      model: openrouter().chat(BRIEF_MODEL),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: stillBriefRequest(counts, direction.trim()) },
            ...pictureUrls.map((image) => ({ type: "image" as const, image })),
          ],
        },
      ],
      output: Output.object({ schema: Answer, name: "still_brief" }),
    });
    return normalizeStillBrief(result.output, counts, direction);
  } catch (error) {
    console.error("Could not label a UGC video's pictures. Drawing the still from their order alone.", error);
    return null;
  }
};
