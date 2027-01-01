/** Pages that show one project's work. A link to one has to say which project it is in. */
const PROJECT_PAGES = ["/videos", "/editor", "/productions", "/characters", "/create", "/coach", "/studio", "/dashboard"];

/**
 * A link that opens `path` inside a project, whichever one the browser has open (app/p/[projectId]).
 * Links are left plain until an account has projects, and for paths that aren't a project's page.
 */
export const projectPath = (projectId: string | null, path: string) =>
  projectId && PROJECT_PAGES.some((page) => path === page || path.startsWith(`${page}/`) || path.startsWith(`${page}?`))
    ? `/p/${encodeURIComponent(projectId)}${path}`
    : path;

/** Where /p/<project>/<path> goes once the project is open. Always a path on this site. */
export const pathAfterProject = (segments: readonly string[], search = "") => {
  const clean = segments.filter((segment) => segment && segment !== "." && segment !== "..").map((segment) => encodeURIComponent(segment));
  return clean.length > 0 ? `/${clean.join("/")}${search}` : "/dashboard";
};

/** Pages that exist in every project, so a switch can stay on them. Anything else may belong to the old one. */
const SHARED_PAGES = /^\/(dashboard|videos|characters|voices|tools|studio|create(\/[^/]+)?)\/?$/;

/** The page to load after switching project from `pathname`. */
export const pathAfterSwitch = (pathname: string) => (SHARED_PAGES.test(pathname) ? pathname : "/dashboard");
