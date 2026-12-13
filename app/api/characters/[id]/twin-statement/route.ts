import { submitTwinStatement, withdrawTwinStatement } from "@/lib/characters/library";
import { characterRoute, jsonBody } from "@/lib/characters/route-helpers";

/** Body: { key } — the upload key of the statement recorded on camera. The face match runs in the background. */
export const POST = characterRoute(async (userId, { id }, request) => {
  const body = await jsonBody(request);
  return Response.json({ character: await submitTwinStatement(userId, id, body.key) }, { status: 202 });
});

/** Withdraws the statement, which locks Twin Video for this character again. */
export const DELETE = characterRoute(async (userId, { id }) => Response.json({ character: await withdrawTwinStatement(userId, id) }));
