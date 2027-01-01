import { connection } from "next/server";
import { listWorkspaces } from "@/lib/projects/store";
import { getCurrentUser } from "@/lib/session";
import { ProjectSwitcher } from "./project-switcher";

/** The project switcher with the account's projects in it. It reads the session, so render it inside <Suspense>. */
export async function StudioProjects({ menu = false }: { menu?: boolean }) {
  await connection();
  const user = await getCurrentUser();
  const projects = (await listWorkspaces(user.accountId)).map(({ id, name }) => ({ id, name }));
  return <ProjectSwitcher current={user.project} projects={projects} menu={menu} />;
}
