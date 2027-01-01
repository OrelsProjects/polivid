import { MAIN_PROJECT, PROJECT_COOKIE } from "./rules";

const readCookie = () => {
  const entry = document.cookie.split("; ").find((item) => item.startsWith(`${PROJECT_COOKIE}=`));
  return entry ? decodeURIComponent(entry.slice(PROJECT_COOKIE.length + 1)) || MAIN_PROJECT : MAIN_PROJECT;
};

let loadedIn: string | null = null;

/**
 * The project this page was loaded in, for keeping drafts apart. Read once: switching always loads a new
 * page, and a page another tab switched away from should keep saving to its own project's drafts.
 */
export const openProjectId = () => {
  if (typeof document === "undefined") return MAIN_PROJECT;
  loadedIn ??= readCookie();
  return loadedIn;
};

/** Opens a project and loads `path` in it. False when it couldn't, and then nothing has changed. */
export const switchProject = async (projectId: string, path: string) => {
  const response = await fetch("/api/projects/active", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ project: projectId }),
  }).catch(() => null);
  if (!response?.ok) return false;
  // A full load, so nothing cached from the other project carries over.
  window.location.assign(path);
  return true;
};
