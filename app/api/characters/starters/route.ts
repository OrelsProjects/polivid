import { auth } from "@/auth";
import { listStarters } from "@/lib/characters/starters";

/** The ready-made presenters, each marked with the signed-in person's own copy when they have one. */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to see the presenters." }, { status: 401 });
  return Response.json({ starters: await listStarters(userId) });
}
