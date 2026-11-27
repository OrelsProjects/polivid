import { adoptPartnerStarter } from "@/lib/partners/characters";
import { partnerRoute } from "@/lib/partners/http";

export const maxDuration = 60;

/** Copies a ready-made presenter into the user's characters. Asking twice returns the same copy. */
export const POST = partnerRoute(async (principal, params) => ({ character: await adoptPartnerStarter(principal.userId, params.id) }), 201);
