import "server-only";
import { auth } from "@/auth";
import { ProjectError } from "./store";

/** Whose projects a request may touch, and which one it has open. Null when signed out. */
export const projectSession = async () => {
  const session = await auth();
  return session?.accountId && session.project ? { accountId: session.accountId, project: session.project } : null;
};

export const signInFirst = () => Response.json({ error: "Sign in to use projects." }, { status: 401 });

const STATUS = { invalid: 400, taken: 409, limit: 409, not_found: 404, busy: 409 } as const;

/** Runs `work` and turns a project problem into the message the person should see. */
export const projectResponse = async (work: () => Promise<Response>, fallback: string) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ProjectError) return Response.json({ error: error.message }, { status: STATUS[error.code] });
    console.error(fallback, error);
    return Response.json({ error: fallback }, { status: 500 });
  }
};
