import { z } from "zod";
import { auth } from "@/auth";
import { saveDraftForUser } from "@/lib/editor/projects";
import { MAX_EDIT_TITLE } from "@/lib/editor/draft";
import { TimelineSchema } from "@/lib/editor/schema";

const PROJECT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The cut on screen, which can be newer than the saved one. */
const DraftSchema = z.object({ title: z.string().trim().max(MAX_EDIT_TITLE), timeline: TimelineSchema });

/** Keeps the cut on screen as a new edit of its own. The edit it came from is not changed. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const userId = (await auth())?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to save a draft." }, { status: 401 });
  const { id } = await context.params;
  if (!PROJECT_ID.test(id)) return Response.json({ error: "Not found." }, { status: 404 });
  const parsed = DraftSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  try {
    const draft = await saveDraftForUser(userId, id, { cut: parsed.data });
    if (!draft) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json({ id: draft.id, title: draft.title }, { status: 201 });
  } catch (error) {
    console.error("Could not save a draft", error);
    return Response.json({ error: "Couldn't save the draft. Try again." }, { status: 500 });
  }
}
