import { z } from "zod";
import { MAX_PROJECT_NAME, MAX_PROJECTS } from "@/lib/projects/rules";
import { defineTool } from "@/lib/tools/define";
import { idField } from "@/lib/tools/fields";

const quiet = { readOnly: false, spendsCredits: false, destructive: false, longRunning: false };

const projectField = (description: string) => z.string().trim().min(1).max(120).describe(description);
const nameField = () =>
  z.string().trim().min(1).max(MAX_PROJECT_NAME).describe(`Project name, at most ${MAX_PROJECT_NAME} characters. Each one is unique in the account.`);

/**
 * Projects of the account. These tools act on the account, not inside one project, so they take their own
 * `project` field instead of the one MCP adds to every other tool.
 */
export const projectTools = [
  defineTool({
    name: "list_projects",
    title: "List projects",
    category: "projects",
    summary: "List the account's projects, with how many videos and characters each has.",
    whenToUse: [
      "The person names a project, client, or brand, and you need its id or exact name.",
      "Before working somewhere other than the main workspace.",
    ],
    avoidWhen: ["You want the timelines of the video editor. Use list_my_edits."],
    inputSchema: z.object({}).describe("No input."),
    effects: { ...quiet, readOnly: true },
    approval: "none",
    runsOn: "server",
    surfaces: ["mcp"],
    examples: [{ request: "Which projects do I have?", input: {} }],
  }),
  defineTool({
    name: "create_project",
    title: "Create a project",
    category: "projects",
    summary: "Make an empty project with its own characters, videos, uploads, songs, presets, and edits. Credits are shared with the account.",
    whenToUse: ["They want work kept apart, such as for another client, brand, or show."],
    avoidWhen: [
      "A project with that name exists. Pass it as project on the other tools.",
      `They only want a new video. The account can keep ${MAX_PROJECTS} projects.`,
    ],
    inputSchema: z.object({ name: nameField() }),
    effects: quiet,
    approval: "none",
    runsOn: "server",
    surfaces: ["mcp"],
    examples: [{ request: "Start a project for Acme.", input: { name: "Acme" } }],
  }),
  defineTool({
    name: "rename_project",
    title: "Rename a project",
    category: "projects",
    summary: "Give a project a new name. Its id and everything in it stay the same.",
    whenToUse: ["They want a project called something else."],
    avoidWhen: ["They mean the title of an edit. Use edit_set_project."],
    inputSchema: z.object({
      project: projectField("Project to rename: its id or exact current name. The main workspace can't be renamed."),
      name: nameField(),
    }),
    effects: quiet,
    approval: "none",
    runsOn: "server",
    surfaces: ["mcp"],
    examples: [{ request: "Rename Acme to Acme 2027.", input: { project: "Acme", name: "Acme 2027" } }],
  }),
  defineTool({
    name: "delete_project",
    title: "Delete a project",
    category: "projects",
    summary: "Delete a project and everything in it: characters, videos, uploads, songs, presets, edits, and productions. Can't be undone.",
    whenToUse: ["They asked to delete that whole project, by name."],
    avoidWhen: ["They want one thing in it gone. Use delete_video, delete_character, delete_upload, delete_preset, or delete_edit."],
    inputSchema: z.object({
      project: projectField("Project to delete: its id or exact name. The main workspace can't be deleted."),
    }),
    effects: { ...quiet, destructive: true, longRunning: true },
    approval: "user",
    runsOn: "server",
    surfaces: ["mcp"],
    approvalDetail: (input) => `Delete the project ${String(input.project ?? "")} and everything in it`,
  }),
  defineTool({
    name: "copy_character",
    title: "Copy a character",
    category: "projects",
    summary: "Copy a saved character, with its pictures, clips, looks, and voice, into another project. Free.",
    whenToUse: ["They want someone they already made in a different project. Projects start with no characters."],
    avoidWhen: ["The character should stay the same in both. A copy is separate: later changes to one don't reach the other."],
    inputSchema: z.object({
      characterId: idField("Saved character id, from list_characters in the project it is in now."),
      to: projectField("Project to copy it into: an id, an exact name, or main."),
      from: projectField("Project it is in now: an id, an exact name, or main. Omit for the main workspace.").optional(),
    }),
    effects: { ...quiet, longRunning: true },
    approval: "none",
    runsOn: "server",
    surfaces: ["mcp"],
  }),
];
