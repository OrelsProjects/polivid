import { z } from "zod";
import { defineTool } from "@/lib/tools/define";
import { idField } from "@/lib/tools/fields";

export const projectField = () =>
  idField("Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used.").optional();

export const positionField = () =>
  z.enum(["top", "center", "bottom"]).optional().describe("Where the words sit: top, center, or bottom.");

export const free = { readOnly: false, spendsCredits: false, destructive: false, longRunning: false } as const;

/** A tool that only changes the timeline, for free. */
export const editTool = (definition: {
  name: string;
  title: string;
  summary: string;
  whenToUse: string[];
  avoidWhen?: string[];
  inputSchema: z.ZodType;
}) =>
  defineTool({
    ...definition,
    category: "editor",
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  });
