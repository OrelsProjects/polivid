import "server-only";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import type { ActiveProject } from "@/lib/projects/active";
import { MAIN_PROJECT, MAIN_PROJECT_NAME } from "@/lib/projects/rules";

export interface CurrentUser {
  /** Whose work to read and write: the open project's id, or the account's own. */
  id: string;
  /** The account that signs in and pays, whichever project is open. */
  accountId: string;
  project: ActiveProject;
  email: string | null;
  name: string | null;
  image: string | null;
}

/**
 * Data Access Layer entry point: the signed-in user, or a redirect to /login. When the database is too
 * busy to say, it throws BusyError and the page shows "PoliVid is busy" (components/page-error.tsx).
 *
 * Call it inside a <Suspense> boundary. `connection()` runs first so Auth.js
 * can mint its CSRF token at request time; that uses `crypto.getRandomValues()`,
 * which Cache Components rejects during prerender. React's cache() dedupes it
 * within one request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  await connection();
  const session = await auth();
  const user = session?.user;
  if (!session || !user?.id) redirect("/login");
  return {
    id: user.id,
    accountId: session.accountId ?? user.id,
    project: session.project ?? { id: MAIN_PROJECT, name: MAIN_PROJECT_NAME },
    email: user.email ?? null,
    name: user.name ?? null,
    image: user.image ?? null,
  };
});

/** Only allow same-site relative paths as post-login destinations. */
export const safeCallbackUrl = (value: unknown, fallback = "/dashboard") =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : fallback;
