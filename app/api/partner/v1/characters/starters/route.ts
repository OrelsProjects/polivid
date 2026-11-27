import { listPartnerStarters } from "@/lib/partners/characters";
import { partnerRoute } from "@/lib/partners/http";

/** The ready-made presenters, each with the user's own copy when they have one. */
export const GET = partnerRoute(async (principal) => ({ starters: await listPartnerStarters(principal.userId) }));
