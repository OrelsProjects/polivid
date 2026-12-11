import { z } from "zod";
import { auth } from "@/auth";
import { InsufficientCreditsError, insufficientCreditsResponse } from "@/lib/billing/errors";
import { AddShotError, filmAddedShots, planAddedShots } from "@/lib/editor/add-shot";
import { CreateVideoError } from "@/lib/video/create-request";
import { GENERATION_MODEL_IDS } from "@/lib/video/models";
import { PlanShotsError } from "@/lib/video/plan-shots";
import { MAX_PROMPT_LENGTH, MAX_VIDEO_LENGTH } from "@/lib/video/schema";
import { MAX_SKIT_BEATS, MAX_SKIT_HOLD, MAX_SKIT_SHOT, MAX_SKIT_SOUND } from "@/lib/video/skit";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const Body = z.object({
  /** `plan` prices the shots for free; `film` spends and films them. */
  action: z.enum(["plan", "film"]),
  script: z.string().trim().min(3).max(MAX_PROMPT_LENGTH),
  model: z.enum(GENERATION_MODEL_IDS).optional(),
  plan: z
    .array(
      z.object({
        shot: z.string().trim().min(1).max(MAX_SKIT_SHOT),
        seconds: z.number().int().min(1).max(MAX_VIDEO_LENGTH),
        sound: z.string().trim().max(MAX_SKIT_SOUND).optional().default(""),
        soundAt: z.number().min(0).max(MAX_VIDEO_LENGTH).optional(),
        hold: z.number().min(0).max(MAX_SKIT_HOLD).optional().default(0),
      }),
    )
    .min(1)
    .max(MAX_SKIT_BEATS)
    .optional(),
});

/**
 * New shots at the end of an edit. `plan` returns what each shot films, how long it runs and the
 * credits. `film` queues them; the finished video is added to the end of the main track on its own.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await context.params;
  if (!ID.test(id)) return Response.json({ error: "Not found." }, { status: 404 });
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Write what happens next." }, { status: 400 });
  const { action, script, model, plan } = body.data;
  try {
    if (action === "plan") return Response.json(await planAddedShots(userId, id, { script, modelId: model }));
    const { jobId, credits } = await filmAddedShots(userId, id, { script, modelId: model, plan });
    return Response.json({ jobId, credits }, { status: 202 });
  } catch (error) {
    if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
    if (error instanceof AddShotError || error instanceof PlanShotsError || error instanceof CreateVideoError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Could not add the shots", error);
    return Response.json({ error: "Couldn't add the shots. Try again." }, { status: 500 });
  }
}
