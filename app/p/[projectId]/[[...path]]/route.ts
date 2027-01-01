import { redirect } from "next/navigation";
import { openProject } from "@/lib/projects/active";
import { projectSession } from "@/lib/projects/http";
import { pathAfterProject } from "@/lib/projects/links";
import { resolveProject } from "@/lib/projects/store";

/**
 * Opens a page inside a project: /p/<project>/videos/<id> switches this browser to the project, then goes
 * to /videos/<id>. Agents hand out these links, because the browser may have another project open.
 * Link here with a plain <a>, never next/link: a prefetch would switch the project.
 */
export async function GET(request: Request, context: { params: Promise<{ projectId: string; path?: string[] }> }) {
  const { projectId, path = [] } = await context.params;
  const url = new URL(request.url);
  const session = await projectSession();
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(url.pathname + url.search)}`);
  const project = await resolveProject(session.accountId, projectId);
  if (!project) redirect("/projects?missing=1");
  await openProject(project.id);
  redirect(pathAfterProject(path, url.search));
}
