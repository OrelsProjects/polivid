import "server-only";
import { cookies } from "next/headers";
import type { ViewAsSession } from "@/lib/auth/view-as-session";
import { ownedProject } from "./store";
import { MAIN_PROJECT, MAIN_PROJECT_NAME, PROJECT_COOKIE } from "./rules";

/**
 * Which project this browser is working in. The cookie only holds an id: it is checked against the
 * signed-in account on every request, so a changed or stale one just means the main workspace.
 */
const PROJECT_COOKIE_DAYS = 365;

export interface ActiveProject {
  /** "main" for the account's own workspace. */
  id: string;
  name: string;
}

export interface AppSession extends ViewAsSession {
  /** The account that signs in and pays. The same as user.id unless a project is open. */
  accountId?: string;
  project?: ActiveProject;
}

const MAIN: ActiveProject = { id: MAIN_PROJECT, name: MAIN_PROJECT_NAME };

/**
 * The session with the open project applied: `user.id` becomes the project's, so everything read and
 * written belongs to it, while the name, email, and picture stay the person's.
 */
export const applyProject = async (session: ViewAsSession | null): Promise<AppSession | null> => {
  const accountId = session?.user?.id;
  if (!session || !accountId) return session;
  const main = { ...session, accountId, project: MAIN };
  let wanted: string | undefined;
  try {
    wanted = (await cookies()).get(PROJECT_COOKIE)?.value;
  } catch {
    // Outside a request (a script or the worker): nothing is open.
    return main;
  }
  if (!wanted || wanted === MAIN_PROJECT) return main;
  const project = await ownedProject(accountId, wanted);
  if (!project) return main;
  return { ...session, user: { ...session.user, id: project.userId }, accountId, project: { id: project.id, name: project.name } };
};

/** Opens a project in this browser. Only call it with one that `ownedProject` or `resolveProject` returned. */
export const openProject = async (projectId: string) => {
  const store = await cookies();
  if (projectId === MAIN_PROJECT) {
    store.delete(PROJECT_COOKIE);
    return;
  }
  store.set(PROJECT_COOKIE, projectId, {
    // Readable by the page, which keeps unsent drafts apart by project. The id alone opens nothing.
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PROJECT_COOKIE_DAYS * 24 * 60 * 60,
  });
};
