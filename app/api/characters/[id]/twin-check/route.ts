import { checkTwinClips } from "@/lib/characters/library";
import { characterRoute } from "@/lib/characters/route-helpers";

/** Queues the Twin Video check for clips that were never checked. The result arrives on the character. */
export const POST = characterRoute(async (userId, { id }) => Response.json({ character: await checkTwinClips(userId, id) }));
