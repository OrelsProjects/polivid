"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { declineQuoteByHash, quoteWorkspace } from "@/lib/mcp/confirm";
import { publicOrigin } from "@/lib/mcp/origin";
import { runQuote } from "@/lib/mcp/server";
import { projectPath } from "@/lib/projects/links";

const QUOTE_ID = /^[a-f0-9]{64}$/;

/**
 * Approve or decline a quote from the PoliVid page. The quote must belong to the signed-in person, in any
 * of their projects. It runs in the one it was made in, and the browser then opens that one.
 */
export const decideQuote = async (formData: FormData) => {
  const session = await auth();
  const accountId = session?.accountId;
  const quoteId = String(formData.get("quoteId") ?? "");
  if (!QUOTE_ID.test(quoteId)) redirect("/videos");
  const back = `/approve/${quoteId}`;
  if (!accountId) redirect(`/login?callbackUrl=${encodeURIComponent(back)}`);

  const workspace = await quoteWorkspace(accountId, quoteId);
  if (!workspace) redirect(back);
  if (formData.get("decision") !== "approve") {
    await declineQuoteByHash(workspace.userId, quoteId, "page");
    redirect(back);
  }
  const result = await runQuote(quoteId, { accountId, origin: publicOrigin() }, "page");
  const data = (result.structuredContent ?? {}) as { jobId?: unknown; card?: { videoId?: unknown }; error?: unknown };
  const jobId = typeof data.jobId === "string" ? data.jobId : typeof data.card?.videoId === "string" ? data.card.videoId : "";
  if (result.isError || !jobId) {
    const message = typeof data.error === "string" ? data.error : "";
    redirect(message ? `${back}?error=${encodeURIComponent(message)}` : back);
  }
  const video = `/videos/${encodeURIComponent(jobId)}`;
  redirect(session?.project?.id === workspace.id ? video : projectPath(workspace.id, video));
};
