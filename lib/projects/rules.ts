/**
 * What a project may be called, and how the main workspace is named. No database here, so the rules
 * can be tested directly and used in the browser.
 */

export const MAX_PROJECTS = 50;
export const MAX_PROJECT_NAME = 60;

/** Stands for the account's own workspace wherever a project can be named. */
export const MAIN_PROJECT = "main";
export const MAIN_PROJECT_NAME = "Main workspace";

/** Holds the id of the project this browser has open. Missing means the main workspace. */
export const PROJECT_COOKIE = "polivid-project";

/** What the app and agents see of one project. `id` is "main" for the account's own workspace. */
export interface ProjectSummary {
  id: string;
  name: string;
  main: boolean;
  videos: number;
  characters: number;
  createdAt: string;
}

/** One workspace of an account: the id its work is stored under, and how it is named to people. */
export interface Workspace {
  userId: string;
  id: string;
  name: string;
  main: boolean;
}

const squash = (value: string) => value.trim().replace(/\s+/g, " ");

/** Names are compared without case or extra spaces, so two projects can't look the same. */
export const sameProjectName = (a: string, b: string) => squash(a).toLowerCase() === squash(b).toLowerCase();

/** "main", "Main workspace", and "default" all mean the account's own workspace. */
export const isMainProject = (value: string) =>
  [MAIN_PROJECT, MAIN_PROJECT_NAME, "default"].some((name) => sameProjectName(name, value));

/** The workspace an id or a name points at, among the ones given. An id wins over another project's name. */
export const findWorkspace = (all: readonly Workspace[], idOrName: string): Workspace | null => {
  const wanted = idOrName.trim();
  if (!wanted) return null;
  const main = all.find((item) => item.main);
  if (main && (isMainProject(wanted) || wanted === main.userId)) return main;
  return all.find((item) => item.id === wanted) ?? all.find((item) => !item.main && sameProjectName(item.name, wanted)) ?? null;
};

/** The cleaned-up name, or why it can't be used. */
export const parseProjectName = (value: unknown): { name: string } | { problem: string } => {
  const name = typeof value === "string" ? squash(value) : "";
  if (!name) return { problem: "Name the project." };
  if (name.length > MAX_PROJECT_NAME) return { problem: `Keep the name to ${MAX_PROJECT_NAME} characters.` };
  if (isMainProject(name)) return { problem: "That name is taken by your main workspace." };
  return { name };
};

/** The address on a project's row. The .invalid domain can never receive mail, so nobody can sign in to it. */
export const projectEmail = (key: string) => `project+${key}@projects.invalid`;
