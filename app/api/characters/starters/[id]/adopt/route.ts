import { characterRoute } from "@/lib/characters/route-helpers";
import { adoptStarter, StarterError } from "@/lib/characters/starters";

export const maxDuration = 60;

/** Copies a ready-made presenter into the signed-in person's characters. Asking twice returns the same copy. */
export const POST = characterRoute(async (userId, params) => {
  try {
    return Response.json({ character: await adoptStarter(userId, params.id) }, { status: 201 });
  } catch (error) {
    if (error instanceof StarterError) {
      return Response.json({ error: error.message }, { status: error.code === "not_found" ? 404 : 400 });
    }
    throw error;
  }
});
