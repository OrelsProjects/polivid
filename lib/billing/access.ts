import { isAdminEmail } from "@/lib/auth/view-as";

/** Emails that may create without being admins, from CREATOR_EMAILS (comma separated). */
const isCreatorEmail = (email: string) =>
  (process.env.CREATOR_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());

/**
 * Only the owner's accounts (ADMIN_EMAILS), accounts let in by email (CREATOR_EMAILS), and accounts a
 * partner made may create anything. Everyone else is blocked: they can't spend credits, and their plan
 * credits don't refill. CREATOR_EMAILS gives no admin access.
 */
export const canCreate = (user: { email: string; partnerId: string | null }) =>
  Boolean(user.partnerId) || isAdminEmail(user.email) || isCreatorEmail(user.email);
