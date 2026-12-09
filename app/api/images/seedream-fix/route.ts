import { z } from "zod";
import { auth } from "@/auth";
import { InsufficientCreditsError, insufficientCreditsResponse } from "@/lib/billing/errors";
import { MAX_IMAGE_PROMPT } from "@/lib/characters/constants";
import { generateCharacterImage } from "@/lib/characters/generate-image";
import { spendCharacterCredit } from "@/lib/characters/spend";
import { getCharacter } from "@/lib/characters/store";
import { generateImage } from "@/lib/images/generate";
import { SEEDANCE_STILL_MODEL } from "@/lib/images/models";
import { VIDEO_FORMATS } from "@/lib/video/schema";

export const maxDuration = 300;

/** The fix a Seedance refusal returned, run as one click. Spends 1 credit, like any picture. */
const Schema = z.discriminatedUnion("tool", [
  z.object({
    tool: z.literal("generate_image"),
    args: z.object({
      model: z.literal(SEEDANCE_STILL_MODEL),
      prompt: z.string().trim().min(3).max(MAX_IMAGE_PROMPT),
      referenceKeys: z.array(z.string().trim().min(1).max(200)).min(1).max(4),
      format: z.enum(VIDEO_FORMATS).optional(),
    }),
  }),
  z.object({
    tool: z.literal("create_character_portrait"),
    args: z.object({
      model: z.literal(SEEDANCE_STILL_MODEL),
      characterId: z.string().trim().min(1).max(80),
      description: z.string().trim().min(8).max(MAX_IMAGE_PROMPT),
    }),
  }),
]);

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to make a picture." }, { status: 401 });
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That fix can't be run. Pick the picture again." }, { status: 400 });
  const fix = parsed.data;
  try {
    const character = fix.tool === "create_character_portrait" ? await getCharacter(userId, fix.args.characterId) : null;
    if (fix.tool === "create_character_portrait" && !character) {
      return Response.json({ error: "Pick a character from your library." }, { status: 404 });
    }
    const spend = await spendCharacterCredit(userId, fix.tool === "create_character_portrait" ? "character_image" : "image");
    try {
      const made =
        fix.tool === "create_character_portrait"
          ? await generateCharacterImage(userId, fix.args.description, { model: fix.args.model, character })
          : await generateImage(userId, {
              prompt: fix.args.prompt,
              format: fix.args.format,
              referenceKeys: fix.args.referenceKeys,
              model: fix.args.model,
            });
      return Response.json({ ...made, replaces: fix.tool === "generate_image" ? fix.args.referenceKeys[0] : null });
    } catch (error) {
      await spend.refund().catch(() => undefined);
      throw error;
    }
  } catch (error) {
    if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
    const message = error instanceof Error ? error.message : "Couldn't make that picture.";
    return Response.json({ error: message }, { status: 400 });
  }
}
