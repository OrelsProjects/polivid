import "server-only";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import { signAssetToken } from "@/lib/editor/asset-token";
import { readReviewPictures, type ReviewPicture } from "@/lib/editor/review-store";
import { PLAYBOOK_INTRO, playbookMarkdown } from "@/lib/playbook";
import { projectPath } from "@/lib/projects/links";
import { readLastFramePreview } from "@/lib/video/last-frame";
import { findWorkspace, type Workspace } from "@/lib/projects/rules";
import { listWorkspaces, mainWorkspace, videoWorkspace } from "@/lib/projects/store";
import { toolHandlers } from "@/lib/tools/handlers";
import { previewCall } from "@/lib/tools/handlers/manage";
import { unknownProject } from "@/lib/tools/handlers/projects";
import { priceToolCall } from "@/lib/tools/lookup-credits";
import type { ToolContext, ToolDefinition } from "@/lib/tools/types";
import type { McpPrincipal } from "./auth/principal";
import { CONFIRM_FIELD, DECLINE_SPEND_TOOL, splitConfirmToken, splitProject } from "./canonical";
import {
  claimQuoteByHash,
  CONFIRM_SPEND_TOOL,
  declineQuoteByHash,
  quoteToolCall,
  quoteWorkspace,
  recordQuoteOutcome,
  redeemQuote,
  settledQuoteMessage,
  type QuoteOutcome,
  type QuoteVia,
} from "./confirm";
import { hashToken } from "./auth/tokens";
import { isAccountTool, listMcpTools, MCP_TOOLS, mcpApprovalLine, mcpInstructions, mcpNeedsQuote, needsConfirmation } from "./tool-list";
import { hasVideoCard, withVideoCard } from "./apps/card-data";
import { isVideoCardUri, MCP_APP_MIME_TYPE, VIDEO_CARD_URI, videoCardHtml, videoCardResourceMeta } from "./apps/video-card";
import { publicOrigin } from "./origin";

/** Playback links in the card last long enough to watch, not long enough to pass around. */
const PLAYBACK_LINK_MS = 2 * 60 * 60 * 1000;

export const MCP_SERVER_NAME = "polivid";
/** The whole editing playbook as one document. */
export const PLAYBOOK_URI = "polivid://editing-playbook";
export const MCP_SERVER_VERSION = "1.0.0";

const toResult = (output: unknown): CallToolResult => {
  const isError =
    Boolean(output) && typeof output === "object" && typeof (output as { error?: unknown }).error === "string";
  const structured =
    output && typeof output === "object" && !Array.isArray(output) ? (output as Record<string, unknown>) : { result: output ?? null };
  return {
    content: [{ type: "text", text: JSON.stringify(output ?? null) }],
    structuredContent: structured,
    ...(isError ? { isError: true } : {}),
  };
};

/** Shows the agent the pictures as well, so that it works from what is really there. */
const withPictures = (result: CallToolResult, pictures: readonly ReviewPicture[]): CallToolResult =>
  result.isError || pictures.length === 0
    ? result
    : {
        ...result,
        content: [...result.content, ...pictures.map(({ bytes, mimeType }) => ({ type: "image" as const, data: Buffer.from(bytes).toString("base64"), mimeType }))],
      };

const errorResult = (message: string): CallToolResult => toResult({ error: message });

const validTimezone = (value: string | null) => {
  if (!value) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
};

export interface McpRequestContext {
  principal: McpPrincipal;
  timezone?: string | null;
  /** Public origin the card links and plays from. Defaults to APP_PUBLIC_URL. */
  origin?: string;
}

/** Runs one tool call as the principal. Exported for tests and for the route. */
export const callMcpTool = async (name: string, args: unknown, context: McpRequestContext): Promise<CallToolResult> => {
  if (name === CONFIRM_SPEND_TOOL) return confirmSpend(args, context);
  if (name === DECLINE_SPEND_TOOL) return declineSpend(args, context);
  const definition = MCP_TOOLS.get(name);
  const handler = definition ? toolHandlers[definition.name as keyof typeof toolHandlers] : undefined;
  if (!definition || !handler) return errorResult(`Unknown tool: ${name}`);

  const { input: named, confirmToken } = splitConfirmToken(args);
  const { input, project } = isAccountTool(definition) ? { input: named, project: null } : splitProject(named);
  const parsed = definition.inputSchema.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; ");
    return errorResult(`Invalid arguments for ${name}: ${issues}`);
  }
  const data = (parsed.data ?? {}) as Record<string, unknown>;

  const accountId = context.principal.userId;
  const workspaces = await listWorkspaces(accountId);
  // A named project that isn't there stops the call. It never falls back to another one.
  // With none named, a confirmed call runs where it was quoted, and get_video looks where the video is:
  // card pages a host saved before projects existed ask for it by id alone.
  const workspace =
    project !== null
      ? findWorkspace(workspaces, project)
      : ((confirmToken ? await quoteWorkspace(accountId, hashToken(confirmToken)) : null) ??
        (definition.name === "get_video" && workspaces.length > 1
          ? await videoWorkspace(workspaces, String(data.videoId ?? "").trim())
          : null) ??
        mainWorkspace(accountId));
  if (!workspace) return errorResult(await unknownProject(accountId, project ?? ""));
  const userId = workspace.userId;
  const run: RunOptions = { ...callOptions(context), workspace, hasProjects: workspaces.length > 1 };

  if (needsConfirmation(definition)) {
    if (!confirmToken) {
      const credits = await priceToolCall(userId, definition.name, data);
      if (mcpNeedsQuote(definition, credits)) return quoteResult(definition, data, run, { credits });
      // Under the line: it runs now. A paid run says what it cost, so the agent can pass that on.
      return runTool(definition, data, run, credits ? ranWithoutAsking(credits, mcpApprovalLine(definition)) : undefined);
    }
    const redeemed = await redeemQuote(userId, definition.name, data, confirmToken);
    if (!redeemed.ok) {
      if (redeemed.settled) return settledResult(redeemed.settled, run);
      // A stale, used, or mismatched token gets a fresh quote in the same reply, so the agent
      // never loops on an old token. Nothing has run; the person still has to agree.
      return quoteResult(definition, data, run, undefined, {
        reason: redeemed.reason,
        note: "Use only this new confirmToken, never an earlier one. ",
      });
    }
    const result = await runTool(definition, data, run);
    await recordQuoteOutcome(hashToken(confirmToken), approvedOutcome(result, "agent"));
    return result;
  }
  return runTool(definition, data, run);
};

/** Who is calling and from where, before a project is picked. */
export interface CallOptions {
  /** The account the credential belongs to. Its projects are the only ones a call can reach. */
  accountId: string;
  timezone?: string;
  origin?: string;
}

interface RunOptions extends CallOptions {
  /** The project the call runs in. */
  workspace: Workspace;
  /** An account with no projects sees no mention of them. */
  hasProjects: boolean;
}

const callOptions = (context: McpRequestContext): CallOptions => ({
  accountId: context.principal.userId,
  timezone: context.timezone ?? undefined,
  origin: context.origin,
});

/** Says which project a result came from, and makes its app link open there. */
const placed = (definition: ToolDefinition, output: unknown, run: RunOptions): unknown => {
  if (!run.hasProjects || isAccountTool(definition)) return output;
  const row = output && typeof output === "object" && !Array.isArray(output) ? (output as Record<string, unknown>) : { result: output ?? null };
  return {
    ...row,
    ...(typeof row.href === "string" ? { href: projectPath(run.workspace.id, row.href) } : {}),
    inProject: { id: run.workspace.id, name: run.workspace.name },
  };
};

/** Prices a call and hands back a token. `problem` says why an earlier token didn't work. */
const quoteResult = async (
  definition: ToolDefinition,
  data: Record<string, unknown>,
  run: RunOptions,
  priced?: { credits: number | null },
  problem?: { reason: string; note?: string },
) => {
  const preview = await previewCall(run.workspace.userId, definition.name, data);
  if (preview && "error" in preview) return toResult(placed(definition, preview, run));
  const fresh = await quoteToolCall(run.workspace.userId, definition, data, priced, preview);
  return toResult(
    placed(
      definition,
      problem
        ? {
            ...fresh,
            tokenProblem: problem.reason,
            next: `${problem.reason} Nothing was started or charged. ${problem.note ?? ""}${fresh.next}`,
          }
        : fresh,
      run,
    ),
  );
};

/** Added to the result of a spend that ran without a quote. */
const ranWithoutAsking = (credits: number, line: number) => ({
  autoApproved: {
    credits,
    note: `This costs ${credits} credits. It is under ${line}, so it ran without asking. Tell the person what it cost.`,
  },
});

/**
 * Runs a validated (and, if needed, confirmed) call, adding the video card data for video tools.
 * `extra` is merged into a result that isn't an error.
 */
const runTool = async (
  definition: ToolDefinition,
  data: Record<string, unknown>,
  run: RunOptions,
  extra?: Record<string, unknown>,
) => {
  const handler = toolHandlers[definition.name as keyof typeof toolHandlers];
  const { userId } = run.workspace;
  const ctx: ToolContext = {
    userId,
    attachedReferenceKeys: [],
    attachedCharacterId: "",
    attachedMedia: [],
    timezone: validTimezone(run.timezone ?? null),
    origin: run.origin,
  };
  try {
    const handled = await handler(data, ctx);
    const plain = handled && typeof handled === "object" && !Array.isArray(handled) ? (handled as Record<string, unknown>) : null;
    const output = placed(definition, extra && plain && typeof plain.error !== "string" ? { ...plain, ...extra } : handled, run);
    if (definition.name === "get_video_last_frame") {
      const frame = await readLastFramePreview(String(data.videoId ?? "").trim());
      return withPictures(toResult(output), frame ? [{ bytes: frame, mimeType: "image/jpeg" }] : []);
    }
    // The handler has checked that the review is theirs: anything else came back as an error.
    if (definition.name === "get_edit_review" && plain?.status === "ready") {
      return withPictures(toResult(output), await readReviewPictures(String(data.reviewId ?? "").trim()));
    }
    if (!hasVideoCard(definition)) return toResult(output);
    const origin = run.origin ?? publicOrigin();
    return toResult(
      withVideoCard(
        output,
        origin,
        (videoId) => {
          const token = signAssetToken(userId, { type: "video", videoId }, PLAYBACK_LINK_MS);
          return `${origin}/api/editor/assets/${encodeURIComponent(token)}`;
        },
        run.hasProjects ? run.workspace.id : null,
      ),
    );
  } catch (error) {
    console.error(`MCP tool ${definition.name} failed`, error);
    return errorResult(`${definition.title} failed on the server. Try again, or report it if it keeps happening.`);
  }
};

/** The job a confirmed call started, read from its result. */
const startedJobId = (result: CallToolResult) => {
  const data = (result.structuredContent ?? {}) as { jobId?: unknown; card?: { videoId?: unknown } };
  const id = typeof data.jobId === "string" ? data.jobId : typeof data.card?.videoId === "string" ? data.card.videoId : "";
  return id || undefined;
};

const approvedOutcome = (result: CallToolResult, via: QuoteVia): QuoteOutcome => {
  const jobId = startedJobId(result);
  return { kind: "approved", via, ...(jobId ? { jobId } : {}) };
};

/**
 * A quote that was already approved or declined. An approved video comes back as its live status,
 * so the card shows progress and the agent knows the job id. Nothing runs again.
 */
const settledResult = async (outcome: QuoteOutcome, run: RunOptions) => {
  const next = settledQuoteMessage(outcome);
  const getVideo = MCP_TOOLS.get("get_video");
  if (outcome.kind === "approved" && outcome.jobId && getVideo) {
    const status = await runTool(getVideo, { videoId: outcome.jobId }, run);
    const data = (status.structuredContent ?? {}) as Record<string, unknown>;
    if (!status.isError) return toResult({ ...data, alreadyApproved: true, jobId: outcome.jobId, next });
  }
  return toResult({ settled: outcome.kind, ...(outcome.kind === "approved" && outcome.jobId ? { jobId: outcome.jobId } : {}), next });
};

const tokenFrom = (args: unknown) =>
  args && typeof args === "object" ? String((args as Record<string, unknown>)[CONFIRM_FIELD] ?? "").trim() : "";

const viaFrom = (args: unknown): QuoteVia =>
  args && typeof args === "object" && (args as Record<string, unknown>).via === "card" ? "card" : "agent";

/**
 * Runs a quote the person agreed to, by its token hash. Used by confirm_spend (agent or card) and
 * by the approval page. The arguments come from the quote, so nothing is repeated, and a quote
 * that was already settled reports what happened instead of running twice.
 */
export const runQuote = async (tokenHash: string, options: CallOptions, via: QuoteVia): Promise<CallToolResult> => {
  const workspace = await quoteWorkspace(options.accountId, tokenHash);
  if (!workspace) return errorResult("That confirm token is unknown. Nothing was started. Ask for a new quote.");
  const run: RunOptions = { ...options, workspace, hasProjects: (await listWorkspaces(options.accountId)).length > 1 };
  const claimed = await claimQuoteByHash(workspace.userId, tokenHash);
  if (!claimed.ok) {
    if (claimed.settled) return settledResult(claimed.settled, run);
    const definition = claimed.toolName ? MCP_TOOLS.get(claimed.toolName) : undefined;
    const input = claimed.input && typeof claimed.input === "object" && !Array.isArray(claimed.input) ? (claimed.input as Record<string, unknown>) : null;
    if (definition && input && via !== "page") return quoteResult(definition, input, run, undefined, { reason: claimed.reason });
    return errorResult(`${claimed.reason} Nothing was started. Ask for a new quote.`);
  }
  const definition = MCP_TOOLS.get(claimed.toolName);
  if (!definition) return errorResult("That quote is for a tool that no longer exists.");
  const parsed = definition.inputSchema.safeParse(claimed.input);
  if (!parsed.success) return errorResult("The quoted arguments are no longer valid. Ask for a new quote.");
  const result = await runTool(definition, (parsed.data ?? {}) as Record<string, unknown>, run);
  if (!result.isError) await recordQuoteOutcome(tokenHash, approvedOutcome(result, via));
  return result;
};

/** confirm_spend: runs a quoted call from its token alone (some clients block repeated calls as duplicates). */
const confirmSpend = async (args: unknown, context: McpRequestContext): Promise<CallToolResult> => {
  const token = tokenFrom(args);
  if (!token) return errorResult(`Pass the ${CONFIRM_FIELD} from the quote.`);
  return runQuote(hashToken(token), callOptions(context), viaFrom(args));
};

/** decline_spend: the person said no. The quote can't be confirmed afterwards. */
const declineSpend = async (args: unknown, context: McpRequestContext): Promise<CallToolResult> => {
  const token = tokenFrom(args);
  if (!token) return errorResult(`Pass the ${CONFIRM_FIELD} from the quote.`);
  const workspace = await quoteWorkspace(context.principal.userId, hashToken(token));
  if (!workspace) return toResult({ declined: false, next: "That quote is unknown." });
  const declined = await declineQuoteByHash(workspace.userId, hashToken(token), viaFrom(args));
  if (!declined.ok) return toResult({ declined: false, next: declined.reason });
  return toResult({ declined: true, next: "Declined. Nothing was started or charged. Don't run it unless the person asks again." });
};

/** A fresh server per request. The transport is stateless, so nothing is shared between calls. */
export const buildMcpServer = (context: McpRequestContext) => {
  const server = new Server(
    { name: MCP_SERVER_NAME, title: "PoliVid", version: MCP_SERVER_VERSION },
    { capabilities: { tools: {}, resources: {} }, instructions: mcpInstructions() },
  );
  const origin = context.origin ?? publicOrigin();
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: listMcpTools() }));
  // The PoliVid card (MCP Apps). Hosts without MCP Apps support never read it; tools still return text.
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: VIDEO_CARD_URI,
        name: "PoliVid video card",
        description: "Shows a PoliVid video being made, then plays it.",
        mimeType: MCP_APP_MIME_TYPE,
        _meta: videoCardResourceMeta(origin),
      },
      {
        uri: PLAYBOOK_URI,
        name: "AI editing playbook",
        description: `${PLAYBOOK_INTRO} read_editing_playbook reads and searches it topic by topic.`,
        mimeType: "text/markdown",
      },
    ],
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    if (request.params.uri === PLAYBOOK_URI) {
      return { contents: [{ uri: PLAYBOOK_URI, mimeType: "text/markdown", text: playbookMarkdown() }] };
    }
    if (!isVideoCardUri(request.params.uri)) throw new Error(`Unknown resource: ${request.params.uri}`);
    return {
      contents: [
        { uri: request.params.uri, mimeType: MCP_APP_MIME_TYPE, text: videoCardHtml(origin), _meta: videoCardResourceMeta(origin) },
      ],
    };
  });
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    callMcpTool(request.params.name, request.params.arguments ?? {}, context),
  );
  return server;
};
