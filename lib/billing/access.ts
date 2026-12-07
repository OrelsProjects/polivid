import { isAdminEmail } from "@/lib/auth/view-as";

/**
 * Only the owner's accounts (ADMIN_EMAILS) and accounts a partner made may create anything. Everyone
 * else is blocked: they can't spend credits, and their plan credits don't refill.
 */
export const canCreate = (user: { email: string; partnerId: string | null }) =>
  Boolean(user.partnerId) || isAdminEmail(user.email);
