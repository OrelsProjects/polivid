import type { z } from "zod";

/** What the tool is for. The catalog and the Coach's tool index are grouped by this. */
export const TOOL_CATEGORIES = [
  "make",
  "plan",
  "assets",
  "library",
  "jobs",
  "editor",
  "account",
  "projects",
  "navigate",
  "ask",
] as const;

export type ToolCategory = (typeof TOOL_CATEGORIES)[number];

export const TOOL_CATEGORY_LABELS: Record<ToolCategory, string> = {
  make: "Make",
  plan: "Plan",
  assets: "Assets",
  library: "Library",
  jobs: "Jobs",
  editor: "Editor",
  account: "Account",
  projects: "Projects",
  navigate: "Navigate",
  ask: "Ask",
};

/**
 * Side effects, named so a future MCP adapter can copy them onto tool annotations.
 * `readOnly` maps to `readOnlyHint`, `destructive` to `destructiveHint`.
 * A tool that changes something outside the chat is not read-only, so `openWorldHint` is the opposite of `readOnly`.
 */
export interface ToolEffects {
  readOnly: boolean;
  spendsCredits: boolean;
  destructive: boolean;
  longRunning: boolean;
}

export interface ToolExample {
  request: string;
  input: Record<string, unknown>;
}

/**
 * One capability the Coach (and, later, MCP) can call.
 * Definitions stay free of server code so the browser can read titles and approval text.
 */
export interface ToolDefinition {
  /** Stable snake_case name. Never rename a tool that a saved chat may mention. */
  name: string;
  /** Short label for approval cards, action cards, and the catalog. */
  title: string;
  category: ToolCategory;
  /** One line on what the tool does. */
  summary: string;
  /** When the Coach should pick this tool instead of another. */
  whenToUse: string[];
  /** Common wrong picks, and what to do instead. */
  avoidWhen?: string[];
  /** Every field should have a `.describe()`, so the model and the catalog know what to pass. */
  inputSchema: z.ZodType;
  effects: ToolEffects;
  /** `user` shows an approval card and blocks the call until the person accepts. */
  approval: "none" | "user";
  /**
   * `server` runs in the request. `client` is finished in the browser.
   * Ask tools are `client` plus `awaitsPerson`: the person answers, and nothing runs automatically.
   */
  runsOn: "server" | "client";
  awaitsPerson?: boolean;
  surfaces: ("coach" | "mcp")[];
  /**
   * `legacy` tools stay registered so old chats still validate, but the model does not see them
   * and they are left out of the tool index and the catalog.
   */
  status?: "live" | "legacy";
  /** The line under the approval card title. */
  approvalDetail?: (input: Record<string, unknown>) => string;
  /**
   * Ask before a spend at or above this many credits.
   * Omit to use the standard line. A storyboard uses a lower one.
   */
  approvalCredits?: number;
  /** Create mode this tool queues. Used to price the call before it runs. */
  videoMode?: string;
  examples?: ToolExample[];
}

export type AttachedMediaKind = "image" | "audio" | "video";

export interface AttachedMedia {
  key: string;
  kind: AttachedMediaKind;
}

/** Everything a tool handler is allowed to know about the current turn. */
export interface ToolContext {
  /** Whose work the tool acts on. Over MCP this is the named project's id. For "projects" tools it is the account. */
  userId: string;
  /** Chat this turn belongs to, when the Coach is the caller. */
  threadId?: string;
  /** Editor project linked to that chat, once the video is ready. */
  projectId?: string;
  /** Picture keys from "Attached reference pictures:" notes. */
  attachedReferenceKeys: readonly string[];
  /** Character id from "Attached character:" notes. Empty when they did not pick one. */
  attachedCharacterId: string;
  /** Footage model from a "Generation model:" note on this turn. Empty when they did not pick one. */
  generationModelId?: string;
  /** Clip count from a "Brief changes:" note on this turn. Unset when they did not choose one. */
  clipCount?: number;
  /** Pictures, audio, and video the person attached in this chat. */
  attachedMedia: readonly AttachedMedia[];
  timezone: string;
  /** Public address for links the person opens. Falls back to APP_PUBLIC_URL. */
  origin?: string;
  /** A video for this chat is queued or filming. Change tools must refuse. */
  filming?: boolean;
  /** They asked the Coach to decide and start, with no storyboard and no look confirmation. */
  runWild?: boolean;
}

export type ToolHandler = (input: unknown, ctx: ToolContext) => Promise<unknown>;
