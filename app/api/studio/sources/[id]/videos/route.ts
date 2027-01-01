import { auth } from "@/auth";
import { InsufficientCreditsError, insufficientCreditsResponse } from "@/lib/billing/errors";
import { queueSourceVideos, SourceError } from "@/lib/studio/source-work";
import { CreateVideoError } from "@/lib/video/create-request";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { conceptIds?: string[] } | null;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to make a video." }, { status: 401 });
  try {
    return Response.json(await queueSourceVideos(userId, id, body?.conceptIds ?? []), { status: 202 });
  } catch (error) {
    if (error instanceof SourceError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof InsufficientCreditsError) return insufficientCreditsResponse(error);
    if (error instanceof CreateVideoError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Could not queue source videos", error);
    return Response.json({ error: "Couldn't start those videos. Try again." }, { status: 500 });
  }
}
