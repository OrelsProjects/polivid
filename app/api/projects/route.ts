import { projectResponse, projectSession, signInFirst } from "@/lib/projects/http";
import { createProject, listProjects } from "@/lib/projects/store";

/** The account's projects, main workspace first, and which one this browser has open. */
export async function GET() {
  const session = await projectSession();
  if (!session) return signInFirst();
  return Response.json({ projects: await listProjects(session.accountId), active: session.project.id });
}

/** Body: { name }. */
export async function POST(request: Request) {
  const session = await projectSession();
  if (!session) return signInFirst();
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  return projectResponse(
    async () => Response.json({ project: await createProject(session.accountId, body?.name) }, { status: 201 }),
    "Couldn't create that project. Try again.",
  );
}
