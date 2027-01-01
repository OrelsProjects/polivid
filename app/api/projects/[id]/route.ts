import { openProject } from "@/lib/projects/active";
import { projectResponse, projectSession, signInFirst } from "@/lib/projects/http";
import { MAIN_PROJECT } from "@/lib/projects/rules";
import { deleteProject, renameProject } from "@/lib/projects/store";

/** Deleting stops what is running and removes every file, which can take a while in a big project. */
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };

/** Body: { name }. */
export async function PATCH(request: Request, context: Context) {
  const session = await projectSession();
  if (!session) return signInFirst();
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  return projectResponse(
    async () => Response.json({ project: await renameProject(session.accountId, id, body?.name) }),
    "Couldn't rename that project. Try again.",
  );
}

export async function DELETE(_request: Request, context: Context) {
  const session = await projectSession();
  if (!session) return signInFirst();
  const { id } = await context.params;
  return projectResponse(async () => {
    const deleted = await deleteProject(session.accountId, id);
    if (session.project.id === id) await openProject(MAIN_PROJECT);
    return Response.json({ deleted });
  }, "Couldn't delete that project. Try again.");
}
