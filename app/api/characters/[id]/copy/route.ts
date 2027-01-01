import { copyCharacter } from "@/lib/projects/copy-character";
import { projectResponse, projectSession, signInFirst } from "@/lib/projects/http";
import { ProjectError, resolveProject } from "@/lib/projects/store";

/** Every picture and clip is copied, so a character with long clips takes a while. */
export const maxDuration = 300;

/** Copies a character from the open project into another one. Body: { to }, a project id or "main". */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await projectSession();
  if (!session) return signInFirst();
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { to?: unknown } | null;
  return projectResponse(async () => {
    const [from, to] = await Promise.all([
      resolveProject(session.accountId, session.project.id),
      resolveProject(session.accountId, typeof body?.to === "string" ? body.to : ""),
    ]);
    if (!from || !to) throw new ProjectError("not_found", "That project doesn't exist.");
    const copy = await copyCharacter(from, to, id);
    return Response.json({ characterId: copy.id, project: { id: to.id, name: to.name } }, { status: 201 });
  }, "Couldn't copy that character. Try again.");
}
