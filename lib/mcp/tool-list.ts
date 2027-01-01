import type { Tool } from "@modelcontextprotocol/sdk/types.js";
import { MCP_AUTO_APPROVE_UNDER_CREDITS, spendNeedsApproval } from "@/lib/billing/auto-approve";
import { approvalLine, effectNotes, renderDescription } from "@/lib/tools/describe";
import { MCP_TOOL_DEFS } from "@/lib/tools/registry";
import { mcpAnnotations, toolInputJsonSchema } from "@/lib/tools/to-json-schema";
import { TOOL_CATEGORIES, TOOL_CATEGORY_LABELS, type ToolDefinition } from "@/lib/tools/types";
import { cardToolMeta } from "./apps/card-data";
import { videoCardToolMeta } from "./apps/video-card";
import { CONFIRM_FIELD, CONFIRM_SPEND_TOOL, DECLINE_SPEND_TOOL, PROJECT_FIELD } from "./canonical";

/**
 * Tools that act on the account's projects themselves. They run as the account and name projects in their
 * own fields. Every other tool runs inside one project.
 */
export const isAccountTool = (definition: ToolDefinition) => definition.category === "projects";

/** Tools that can come back with a quote over MCP. Whether one call does is `mcpNeedsQuote`. */
export const needsConfirmation = (definition: ToolDefinition) => definition.approval === "user";

/** The price at which this tool asks over MCP: 50 credits, or the tool's own line when that is lower. */
export const mcpApprovalLine = (definition: ToolDefinition) => approvalLine(definition, MCP_AUTO_APPROVE_UNDER_CREDITS);

/** A low price never waives the ask for a tool that can't be undone, or one that asks for a reason other than credits. */
const alwaysQuotes = (definition: ToolDefinition) =>
  needsConfirmation(definition) && (definition.effects.destructive || !definition.effects.spendsCredits);

/**
 * Whether this call must come back as a quote before it runs. A spend priced under the tool's line
 * runs on the first call. An unknown price (null) and anything that can't be undone always ask.
 */
export const mcpNeedsQuote = (definition: ToolDefinition, credits: number | null) => {
  if (!needsConfirmation(definition)) return false;
  if (alwaysQuotes(definition)) return true;
  return credits === null || spendNeedsApproval(credits, mcpApprovalLine(definition));
};

const CONFIRM_DESCRIPTION =
  `Leave this out. When the call needs the person's OK it returns the price and a token, and nothing runs. After the person agrees, call ${CONFIRM_SPEND_TOOL} with that token instead of repeating this call.`;

const PROJECT_DESCRIPTION =
  "Project to work in: its id or exact name from list_projects. Ids of videos, characters, and uploads only work in the project they belong to. Omit for the main workspace.";

const QUOTE_STEPS = `this call returns a quote (credits, balance, ${CONFIRM_FIELD}) and does nothing. Show the person the cost; if they agree, call ${CONFIRM_SPEND_TOOL} with the ${CONFIRM_FIELD}.`;

const confirmNote = (definition: ToolDefinition) => {
  if (!needsConfirmation(definition)) return "";
  const line = mcpApprovalLine(definition);
  // A line of 1 means every paid call asks, so there is no cheaper case to describe.
  if (alwaysQuotes(definition) || line <= 1) return `\n\nOver MCP this tool runs in two steps: ${QUOTE_STEPS}`;
  return (
    `\n\nOver MCP a call priced under ${line} credits runs right away, without asking; tell the person what it cost. ` +
    `At ${line} credits or more, or when the price can't be known before it runs, ${QUOTE_STEPS}`
  );
};

/** The second step of every quoted tool. It isn't in the registry because only MCP clients need it. */
const confirmSpendTool = (): Tool => ({
  name: CONFIRM_SPEND_TOOL,
  title: "Confirm and run",
  description:
    `Run a call that was quoted earlier, after the person agreed to the price. Pass only the ${CONFIRM_FIELD} from that quote: ` +
    "the exact priced arguments are stored with it. The token works once, for 10 minutes. A video returns a jobId; poll get_video with it. " +
    "If the token is used or expired you get a fresh quote back; ask the person again before confirming that one. Never call this without the person's agreement.",
  inputSchema: {
    type: "object",
    properties: {
      [CONFIRM_FIELD]: { type: "string", description: "The confirmToken from the quote the person agreed to." },
      via: VIA_PROPERTY,
    },
    required: [CONFIRM_FIELD],
  },
  annotations: { title: "Confirm and run", readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  _meta: videoCardToolMeta(),
});

/** The card's buttons call these tools themselves and say so; agents leave it out. */
const VIA_PROPERTY = { type: "string", enum: ["card"], description: "Leave this out. The PoliVid card sets it when the person uses its buttons." };

const declineSpendTool = (): Tool => ({
  name: DECLINE_SPEND_TOOL,
  title: "Decline a quote",
  description:
    `The person said no to a quote. Pass its ${CONFIRM_FIELD}; afterwards it can't be confirmed. Nothing is started or charged. ` +
    "The PoliVid card's Decline button does this too.",
  inputSchema: {
    type: "object",
    properties: {
      [CONFIRM_FIELD]: { type: "string", description: "The confirmToken from the quote the person declined." },
      via: VIA_PROPERTY,
    },
    required: [CONFIRM_FIELD],
  },
  annotations: { title: "Decline a quote", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});

const jsonSchemaFor = (definition: ToolDefinition): Tool["inputSchema"] => {
  const schema = { ...(toolInputJsonSchema(definition.inputSchema) as Record<string, unknown>) };
  delete schema.$schema;
  const properties = { ...((schema.properties as Record<string, unknown> | undefined) ?? {}) };
  if (!isAccountTool(definition)) properties[PROJECT_FIELD] = { type: "string", description: PROJECT_DESCRIPTION };
  if (needsConfirmation(definition)) properties[CONFIRM_FIELD] = { type: "string", description: CONFIRM_DESCRIPTION };
  return { ...schema, type: "object", properties } as Tool["inputSchema"];
};

/** Built once per process: the registry does not change at runtime. */
let toolList: Tool[] | null = null;
export const listMcpTools = () => {
  toolList ??= [
    ...MCP_TOOL_DEFS.map((definition) => ({
    name: definition.name,
    title: definition.title,
    description: renderDescription(definition, MCP_AUTO_APPROVE_UNDER_CREDITS) + confirmNote(definition),
    inputSchema: jsonSchemaFor(definition),
    annotations: { title: definition.title, ...mcpAnnotations(definition.effects) },
    // Hosts that support MCP Apps show the PoliVid card for video tools.
    ...(cardToolMeta(definition) ? { _meta: cardToolMeta(definition) } : {}),
    })),
    confirmSpendTool(),
    declineSpendTool(),
  ];
  return toolList;
};

export const MCP_TOOLS = new Map(MCP_TOOL_DEFS.map((definition) => [definition.name, definition]));

export const mcpInstructions = () => {
  const lines = [
    "PoliVid makes and edits short videos. Every capability of the app is a tool here; the person's account and credits are used.",
    "",
    "Workflow:",
    "1. Discover first: list_modes, list_models, list_templates, list_voices, list_characters, list_presets, list_uploads, list_songs. Don't guess ids.",
    "2. Plan when it helps: make_storyboard or plan_shots, then pass the scene seconds on as cuts. estimate_credits prices any idea for free.",
    `3. A call priced under ${MCP_AUTO_APPROVE_UNDER_CREDITS} credits runs right away, with no approval; tell the person what it cost. A few tools ask at a lower price, and their entry below says which. A call at ${MCP_AUTO_APPROVE_UNDER_CREDITS} credits or more, one whose price can't be known before it runs, or one that can't be undone returns a quote and ${CONFIRM_FIELD} instead, and nothing runs. Show the person the cost, and only after they agree, call ${CONFIRM_SPEND_TOOL} with that ${CONFIRM_FIELD} (or ${DECLINE_SPEND_TOOL} if they say no). The PoliVid card also has Approve and Decline buttons; if the person used them, ${CONFIRM_SPEND_TOOL} with the same token reports what happened and never runs twice.`,
    "4. Videos and productions run in the background. Poll get_video or get_production until the status is ready, failed, or waiting for input.",
    "5. When a video is ready, open_in_editor gives a projectId. Every edit_* tool changes that timeline for free, except edit_add_shot, and edit_read_timeline shows it. Before you edit, read_editing_playbook: it holds the cuts, transitions, trims, sound and scene recipes, with the exact calls. Then work in a loop: analyze_media on the raw clips, a rough cut, edit_check for mistakes, edit_review to see and hear the result, fix, and export_edit when the person wants the file. edit_batch runs many edits as one.",
    "6. To attach your own picture, audio or video, import it with import_media_from_url (when listed) and pass the key it returns.",
    "7. To carry on from a finished video, get_video_last_frame gives the exact frame it ends on. Look at it, then pass its imageKey to make_image_video as mediaKey and write the prompt from that moment.",
    "",
    `Projects: an account can keep work apart in projects, each with its own characters, videos, uploads, songs, presets, productions and edits. Credits are shared. Every tool takes an optional ${PROJECT_FIELD}: an id or exact name from list_projects. Left out, the call runs in the main workspace, so when the person is working in a project, pass it on every call, reads and polling included. Once an account has projects, each result says where it ran in inProject. ${CONFIRM_SPEND_TOOL} runs in the project the quote was made in. copy_character brings a character into another project. In edit tools, projectId is something else: the id of an edit timeline.`,
    "",
    "Tools:",
  ];
  for (const category of TOOL_CATEGORIES) {
    const tools = MCP_TOOL_DEFS.filter((definition) => definition.category === category);
    if (tools.length === 0) continue;
    lines.push(`${TOOL_CATEGORY_LABELS[category]}:`);
    for (const definition of tools) {
      lines.push(`- ${definition.name}: ${definition.summary} ${effectNotes(definition, MCP_AUTO_APPROVE_UNDER_CREDITS)}`);
    }
  }
  return lines.join("\n");
};

