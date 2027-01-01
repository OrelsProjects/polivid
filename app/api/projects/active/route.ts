import { openProject } from "@/lib/projects/active";
import { projectSession, signInFirst } from "@/lib/projects/http";
import { resolveProject } from "@/lib/projects/store";

/** The project this browser has open, as the server sees it. A deleted one reads as the main workspace. */
export async function GET() {
  const session = await projectSession();
  if (!session) return signInFirst();
  return Response.json({ project: session.project });
}

/** Opens a project. Body: { project }, an id or "main". */
export async function POST(request: Request) {
  const session = await projectSession();
  if (!session) return signInFirst();
  const body = (await request.json().catch(() => null)) as { project?: unknown } | null;
  const project = typeof body?.project === "string" ? await resolveProject(session.accountId, body.project) : null;
  if (!project) return Response.json({ error: "That project doesn't exist." }, { status: 404 });
  await openProject(project.id);
  return Response.json({ project: { id: project.id, name: project.name } });
}
