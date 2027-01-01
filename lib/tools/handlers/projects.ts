import "server-only";
import { copyCharacter } from "@/lib/projects/copy-character";
import { MAIN_PROJECT, type Workspace } from "@/lib/projects/rules";
import {
  createProject,
  deleteProject,
  listProjects,
  listWorkspaces,
  ProjectError,
  renameProject,
  resolveProject,
} from "@/lib/projects/store";
import type { ToolHandler } from "@/lib/tools/types";
import { characterForAgent } from "./characters";
import { asRecord, text } from "./support";

// Here ctx.userId is the account, never one of its projects: see callMcpTool.

/** Names the projects that do exist, so the agent can pick one instead of guessing again. */
export const unknownProject = async (accountId: string, wanted: string) => {
  const names = (await listWorkspaces(accountId)).map((item) => (item.main ? MAIN_PROJECT : `"${item.name}"`));
  return `There is no project called "${wanted}". Nothing ran. Projects: ${names.join(", ")}.`;
};

const run = async (work: () => Promise<unknown>) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ProjectError) return { error: error.message };
    throw error;
  }
};

/** A project that can be changed: one of the account's own, and not the main workspace. */
const namedProject = async (accountId: string, wanted: string, action: string): Promise<Workspace> => {
  const project = await resolveProject(accountId, wanted);
  if (!project) throw new ProjectError("not_found", await unknownProject(accountId, wanted));
  if (project.main) throw new ProjectError("invalid", `The main workspace can't be ${action}.`);
  return project;
};

export const listProjectsHandler: ToolHandler = async (_input, ctx) => ({
  projects: await listProjects(ctx.userId),
  next: "Pass a project's id or exact name as project on any other tool to work in it. Left out, tools use main.",
});

export const createProjectHandler: ToolHandler = async (input, ctx) =>
  run(async () => {
    const created = await createProject(ctx.userId, asRecord(input).name);
    return { ...created, next: `It is empty. Pass project: "${created.id}" on other tools to work in it. copy_character brings a character over.` };
  });

export const renameProjectHandler: ToolHandler = async (input, ctx) =>
  run(async () => {
    const row = asRecord(input);
    const project = await namedProject(ctx.userId, text(row.project), "renamed");
    return renameProject(ctx.userId, project.id, row.name);
  });

export const deleteProjectHandler: ToolHandler = async (input, ctx) =>
  run(async () => {
    const project = await namedProject(ctx.userId, text(asRecord(input).project), "deleted");
    return { deleted: true, ...(await deleteProject(ctx.userId, project.id)) };
  });

export const copyCharacterHandler: ToolHandler = async (input, ctx) =>
  run(async () => {
    const row = asRecord(input);
    const find = async (wanted: string) => {
      const project = await resolveProject(ctx.userId, wanted);
      if (!project) throw new ProjectError("not_found", await unknownProject(ctx.userId, wanted));
      return project;
    };
    const from = await find(text(row.from) || MAIN_PROJECT);
    const to = await find(text(row.to));
    const character = await copyCharacter(from, to, text(row.characterId));
    return { ...characterForAgent(character), inProject: { id: to.id, name: to.name } };
  });

/** What deleting this project would take with it, for the person to read before they agree. */
export const describeProjectDelete = async (accountId: string, wanted: string): Promise<{ detail: string } | { error: string }> => {
  try {
    const project = await namedProject(accountId, wanted, "deleted");
    const counts = (await listProjects(accountId)).find((item) => item.id === project.id);
    const count = (value: number, one: string) => `${value} ${one}${value === 1 ? "" : "s"}`;
    return {
      detail:
        `Delete the project "${project.name}" and everything in it: ${count(counts?.videos ?? 0, "video")}, ` +
        `${count(counts?.characters ?? 0, "character")}, and all its uploads, songs, presets, edits, and productions.`,
    };
  } catch (error) {
    if (error instanceof ProjectError) return { error: error.message };
    throw error;
  }
};
