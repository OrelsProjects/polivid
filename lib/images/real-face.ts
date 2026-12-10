import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { hasOpenRouterKey, openrouter } from "@/lib/ai/openrouter";

const FACE_MODEL = "anthropic/claude-haiku-5.5";

const FaceCheck = z.object({ face: z.enum(["lifelike", "none"]) });

/**
 * Whether a picture shows a lifelike human face, which is what Seedance turns down. A cartoon, a
 * mascot or an empty street is fine. When it can't tell it says no: Seedance refuses a face before
 * filming and without charging, so a miss costs less than blocking a picture that would have worked.
 */
export const showsLifelikeFace = async (bytes: Uint8Array, mediaType: string) => {
  if (!hasOpenRouterKey()) return false;
  try {
    const result = await generateText({
      model: openrouter().chat(FACE_MODEL),
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Does this picture show a person's face that looks like a photo of a real human, even if it was made by AI? Answer lifelike if it does. Answer none if there is no face, or every face is a cartoon, illustration, mascot, animal, or plainly animated.",
            },
            { type: "image", image: `data:${mediaType};base64,${Buffer.from(bytes).toString("base64")}` },
          ],
        },
      ],
      output: Output.object({ schema: FaceCheck, name: "face" }),
      abortSignal: AbortSignal.timeout(20_000),
    });
    return result.output.face === "lifelike";
  } catch (error) {
    console.error("Could not tell whether a picture shows a face.", error);
    return false;
  }
};
