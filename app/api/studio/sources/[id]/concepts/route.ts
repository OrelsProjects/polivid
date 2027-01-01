import { auth } from "@/auth";
import { ConceptError } from "@/lib/studio/concepts";
import { SourceError, suggestForSource } from "@/lib/studio/source-work";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to suggest concepts." }, { status: 401 });
  try {
    return Response.json({ source: await suggestForSource(userId, id) });
  } catch (error) {
    if (error instanceof SourceError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof ConceptError) return Response.json({ error: error.message }, { status: 400 });
    console.error("Could not suggest concepts", error);
    return Response.json({ error: "Couldn't suggest concepts. Try again." }, { status: 500 });
  }
}
