import { z } from "zod";
import { auth } from "@/auth";
import { InsufficientCreditsError, insufficientCreditsResponse } from "@/lib/billing/errors";
import { MAX_IMAGE_PROMPT } from "@/lib/characters/constants";
import { spendCharacterCredit } from "@/lib/characters/spend";
import { generateImage } from "@/lib/images/generate";
import { SEEDANCE_STILL_MODEL } from "@/lib/images/models";
import { VIDEO_FORMATS } from "@/lib/video/schema";

export const maxDuration = 300;

/** The fix a Seedance refusal returned, run as one click. Spends 1 credit, like any picture. */
const Schema = z.object({
  tool: z.literal("generate_image"),
  args: z.object({
    model: z.literal(SEEDANCE_STILL_MODEL),
    prompt: z.string().trim().min(3).max(MAX_IMAGE_PROMPT),
    format: z.enum(VIDEO_FORMATS).optional(),
  }),
  replaces: z.string().trim().min(1).max(200),
});

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to make a picture." }, { status: 401 });
  const parsed = Schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That fix can't be run. Pick the picture again." }, { status: 400 });
  const { args, replaces } = parsed.data;
  try {
    const spend = await spendCharacterCredit(userId, "image");
    try {
      const made = await generateImage(userId, args);
      return Response.json({ ...made, replaces });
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
