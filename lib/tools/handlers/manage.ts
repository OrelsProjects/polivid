import "server-only";
import { adoptStarter, listStarters, StarterError } from "@/lib/characters/starters";
import { deleteCharacter } from "@/lib/characters/store";
import { db } from "@/lib/db";
import { deleteProjectForUser, listProjectsForUser, saveDraftForUser } from "@/lib/editor/projects";
import { isOwnedUploadKey } from "@/lib/storage/upload-key";
import { ConceptError } from "@/lib/studio/concepts";
import { conceptsToMake, queueSourceVideos, SourceError, suggestForSource } from "@/lib/studio/source-work";
import { createSource, listSources } from "@/lib/studio/sources";
import type { SourceView } from "@/lib/studio/source-types";
import { removeUpload } from "@/lib/uploads/remove";
import { deleteCustomPreset } from "@/lib/video/custom-presets";
import { deleteVideoForUser } from "@/lib/video/jobs";
import type { ToolHandler } from "@/lib/tools/types";
import { characterForAgent } from "./characters";
import { describeProjectDelete } from "./projects";
import { asRecord, text, toolError } from "./support";

const removed = (done: boolean, id: string, missing: string) => (done ? { deleted: true, deletedId: id } : { error: missing });

export const deleteVideoHandler: ToolHandler = async (input, ctx) => {
  const id = text(asRecord(input).videoId);
  return removed(await deleteVideoForUser(ctx.userId, id), id, "Video not found.");
};

export const deleteCharacterHandler: ToolHandler = async (input, ctx) => {
  const id = text(asRecord(input).characterId);
  return removed(await deleteCharacter(ctx.userId, id), id, "That character was not found.");
};

export const deletePresetHandler: ToolHandler = async (input, ctx) => {
  const id = text(asRecord(input).presetId);
  return removed(await deleteCustomPreset(ctx.userId, id), id, "That saved preset was not found.");
};

export const deleteUploadHandler: ToolHandler = async (input, ctx) => {
  const key = text(asRecord(input).key);
  if (!isOwnedUploadKey(ctx.userId, key)) return { error: "That upload was not found." };
  const outcome = await removeUpload(ctx.userId, [key]);
  if (outcome === "in_use") return { error: "A video that's still being made uses this file. Delete it after the video finishes." };
  return removed(outcome === "removed", key, "That upload was not found.");
};

export const listMyEditsHandler: ToolHandler = async (_input, ctx) => ({
  edits: (await listProjectsForUser(ctx.userId)).map(({ id, ...edit }) => ({ projectId: id, ...edit })),
});

export const saveEditAsDraftHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const draft = await saveDraftForUser(ctx.userId, text(row.projectId), { title: text(row.title) });
  if (!draft) return { error: "That edit was not found." };
  return { projectId: draft.id, title: draft.title, href: `/editor/${draft.id}` };
};

export const deleteEditHandler: ToolHandler = async (input, ctx) => {
  const id = text(asRecord(input).projectId);
  return removed(await deleteProjectForUser(ctx.userId, id), id, "That edit was not found.");
};

const PREVIEW_CHARS = 400;

/** The start of the writing is enough to recognise it. Concepts carry the scripts. */
const sourceForAgent = ({ body, ...source }: SourceView) => ({
  ...source,
  preview: body.length > PREVIEW_CHARS ? `${body.slice(0, PREVIEW_CHARS)}…` : body,
});

export const listSourcesHandler: ToolHandler = async (_input, ctx) => ({
  sources: (await listSources(ctx.userId)).map(sourceForAgent),
});

export const addSourceHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const body = text(row.body);
  if (!body) return { error: "Pass the writing to save." };
  return { source: sourceForAgent(await createSource(ctx.userId, { title: text(row.title), body })) };
};

export const suggestSourceConceptsHandler: ToolHandler = async (input, ctx) => {
  try {
    const source = await suggestForSource(ctx.userId, text(asRecord(input).sourceId));
    return source ? { source: sourceForAgent(source) } : { error: "That source is not in your library." };
  } catch (error) {
    if (error instanceof ConceptError || error instanceof SourceError) return { error: error.message };
    throw error;
  }
};

export const makeSourceVideosHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const ids = Array.isArray(row.conceptIds) ? row.conceptIds.map(text).filter(Boolean) : [];
  try {
    const { jobIds } = await queueSourceVideos(ctx.userId, text(row.sourceId), ids);
    return { jobIds, status: "queued", next: "Poll get_video with each id." };
  } catch (error) {
    return toolError(error, "Couldn't start those videos.");
  }
};

export const listStarterCharactersHandler: ToolHandler = async (_input, ctx) => ({
  starters: await listStarters(ctx.userId, { absolute: true }),
});

export const addStarterCharacterHandler: ToolHandler = async (input, ctx) => {
  try {
    return characterForAgent(await adoptStarter(ctx.userId, text(asRecord(input).starterId)));
  } catch (error) {
    if (error instanceof StarterError) return { error: error.message };
    throw error;
  }
};

/**
 * What a call is about to delete, by name, for the quote the person agrees to. Null when the tool's own
 * line says enough. An `error` means the call can't work, so there is nothing to ask the person.
 */
export const previewCall = async (
  userId: string,
  toolName: string,
  input: Record<string, unknown>,
): Promise<{ detail: string } | { error: string } | null> => {
  if (toolName === "delete_project") return describeProjectDelete(userId, text(input.project));
  if (toolName === "delete_video") {
    const id = text(input.videoId);
    const [video, job] = await Promise.all([
      db.video.findFirst({ where: { id, userId }, select: { title: true } }),
      db.videoJob.findFirst({ where: { id, userId }, select: { status: true } }),
    ]);
    if (!video && !job) return { error: "Video not found." };
    const running = job && ["queued", "running", "paused"].includes(job.status) ? " It is still being made." : "";
    return { detail: `Delete the video "${video?.title || id}" for good.${running}` };
  }
  if (toolName === "delete_character") {
    const row = await db.character.findFirst({ where: { id: text(input.characterId), userId }, select: { name: true } });
    return row ? { detail: `Delete the character "${row.name}" for good.` } : { error: "That character was not found." };
  }
  if (toolName === "delete_preset") {
    const row = await db.stylePreset.findFirst({ where: { id: text(input.presetId), userId }, select: { name: true } });
    return row ? { detail: `Delete the preset "${row.name}" for good.` } : { error: "That saved preset was not found." };
  }
  if (toolName === "delete_edit") {
    const row = await db.editProject.findFirst({ where: { id: text(input.projectId), userId }, select: { title: true } });
    return row ? { detail: `Delete the edit "${row.title}" and its history for good.` } : { error: "That edit was not found." };
  }
  if (toolName === "delete_upload") {
    const key = text(input.key);
    if (!isOwnedUploadKey(userId, key)) return { error: "That upload was not found." };
    const users = await db.character.findMany({
      where: { userId, OR: [{ imageKey: key }, { media: { some: { key } } }] },
      select: { name: true },
    });
    const warning = users.length > 0 ? ` Used by ${users.map((row) => row.name).join(", ")}, who would lose it.` : "";
    return { detail: `Delete the upload ${key} for good.${warning}` };
  }
  if (toolName === "make_source_videos") {
    try {
      await conceptsToMake(userId, text(input.sourceId), Array.isArray(input.conceptIds) ? input.conceptIds.map(text) : []);
    } catch (error) {
      if (error instanceof SourceError) return { error: error.message };
      throw error;
    }
  }
  return null;
};
