import "server-only";
import { transcribeMedia } from "@/lib/ai/transcribe";
import {
  addCaptionsEdit,
  addMediaEdit,
  addMusicEdit,
  captionLinesFromTranscript,
  readTimeline,
  replaceMediaEdit,
  type EditChange,
} from "@/lib/editor/coach-edits";
import { checkEdit } from "@/lib/editor/check";
import { spokenVideoId } from "@/lib/editor/draft";
import {
  applyProjectEdit,
  getProjectForUser,
  listRevisionsForUser,
  restoreRevisionForUser,
  revertProjectForUser,
  undoLastEditForUser,
} from "@/lib/editor/projects";
import { directAssetUrl } from "@/lib/editor/render-assets";
import { assetById, findItem, timelineDurationInFrames, type Asset, type Timeline } from "@/lib/editor/schema";
import type { EditProjectView } from "@/lib/editor/types";
import { getCharacter } from "@/lib/characters/store";
import { db } from "@/lib/db";
import { readSongDraft } from "@/lib/music/song-draft";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { signedGetUrl } from "@/lib/storage/s3";
import { isAudioKey, isImageKey, isOwnedUploadKey, isVideoKey } from "@/lib/storage/upload-key";
import type { ToolContext, ToolHandler } from "@/lib/tools/types";
import { describeClipSound, spokenFromArtifacts } from "@/lib/video/clip-sound";
import { hasFootage, hasVoiceLayer } from "@/lib/video/footage";
import { readJobInput } from "@/lib/video/job-status";
import { readVideoMedia } from "@/lib/video/media-store";
import { dimensionsFor, FPS } from "@/lib/video/schema";
import { OFF_VOICE_ID, STUDIO_VOICE_ID } from "@/lib/voice/constants";
import { getVideoForUser } from "@/lib/videos";
import { AddShotError, filmAddedShots, planAddedShots, type AddedShotPlan } from "@/lib/editor/add-shot";
import { asRecord, text } from "./support";
import { batchPlan, EDIT_BUILDERS, EditInputError, type EditPlan } from "./edit-builders";
import type { FileEdit } from "@/lib/tools/defs/edit";

const MAX_TRANSCRIPT_BYTES = 8_000_000;

const projectIdOf = (input: Record<string, unknown>, ctx: ToolContext) => text(input.projectId) || ctx.projectId || "";

const numberOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

const saved = (project: EditProjectView, change: EditChange, summary: string) => ({
  project,
  changedItemIds: change.changedItemIds,
  summary,
  ...(change.note ? { note: change.note } : {}),
});

const runEdit = async (
  ctx: ToolContext,
  input: Record<string, unknown>,
  summary: string,
  edit: (timeline: Timeline) => EditChange,
  options: { title?: string } = {},
) => {
  const projectId = projectIdOf(input, ctx);
  if (!projectId) return { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
  try {
    let change: EditChange | null = null;
    const project = await applyProjectEdit(
      ctx.userId,
      projectId,
      (timeline) => {
        change = edit(timeline);
        return change.timeline;
      },
      { title: options.title, reason: summary },
    );
    if (!change) return { error: "Couldn't edit that timeline." };
    return saved(project, change, summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't edit that timeline.";
    return { error: message === "Not found." ? "That project was not found." : message };
  }
};

const runPlan = (ctx: ToolContext, row: Record<string, unknown>, build: (row: Record<string, unknown>) => EditPlan) => {
  let plan: EditPlan;
  try {
    plan = build(row);
  } catch (error) {
    if (error instanceof EditInputError) return Promise.resolve({ error: error.message });
    throw error;
  }
  return runEdit(ctx, row, plan.summary, plan.edit, { title: plan.title });
};

/** A handler for an edit tool that only changes the timeline. */
const planHandler =
  (name: keyof typeof EDIT_BUILDERS): ToolHandler =>
  async (input, ctx) =>
    runPlan(ctx, asRecord(input), EDIT_BUILDERS[name]);

const voiceWasUsed = async (userId: string, characterId: string, premadeVoiceId: string) => {
  if (!characterId || characterId === OFF_VOICE_ID) return false;
  if (characterId === STUDIO_VOICE_ID || premadeVoiceId) return true;
  const character = await getCharacter(userId, characterId);
  return Boolean(character?.providerVoiceId);
};

/** Footage has no voiceover. A character voice is stored beside it and played as its own clip. */
const soundForProject = async (userId: string, sourceVideoId: string | null) => {
  if (!sourceVideoId) return describeClipSound({ found: false, hasVoice: false });
  const job = await db.videoJob.findFirst({
    where: { id: sourceVideoId, userId },
    select: { input: true, artifacts: true },
  });
  if (!job) return describeClipSound({ found: false, hasVoice: false });
  const fields = readJobInput(job.input);
  const spoken = spokenFromArtifacts(job.artifacts);
  const layered = await hasVoiceLayer(sourceVideoId);
  return describeClipSound({
    found: true,
    mode: fields.mode,
    spoken,
    hasVoice: layered || (await voiceWasUsed(userId, fields.characterId, fields.voiceId)),
    layered,
  });
};

export const editReadTimelineHandler: ToolHandler = async (input, ctx) => {
  const projectId = projectIdOf(asRecord(input), ctx);
  if (!projectId) return { error: "This chat has no video project yet." };
  const project = await getProjectForUser(ctx.userId, projectId);
  if (!project) return { error: "That project was not found." };
  const timeline = readTimeline(project.timeline, { detail: asRecord(input).detail === true });
  const items = timeline.tracks.flatMap((track) => track.items);
  const videoItemId = items.find((item) => item.kind === "video")?.id ?? null;
  const voiceItemId = items.find((item) => item.kind === "audio" && item.name?.startsWith("Voiceover"))?.id ?? null;
  const sound = await soundForProject(ctx.userId, spokenVideoId(project));
  return {
    projectId: project.id,
    title: project.title,
    version: project.version,
    ...timeline,
    sound: { ...sound, videoItemId, voiceItemId },
  };
};

export const editAddTextHandler = planHandler("edit_add_text");
export const editUpdateTextHandler = planHandler("edit_update_text");
export const editTrimHandler = planHandler("edit_trim");
export const editSplitHandler = planHandler("edit_split");
export const editRemoveHandler = planHandler("edit_remove");
export const editMoveHandler = planHandler("edit_move");
export const editSetProjectHandler = planHandler("edit_set_project");
export const editAddTrackHandler = planHandler("edit_add_track");
export const editUpdateTrackHandler = planHandler("edit_update_track");
export const editRemoveTrackHandler = planHandler("edit_remove_track");
export const editReorderTrackHandler = planHandler("edit_reorder_track");
export const editDuplicateHandler = planHandler("edit_duplicate");
export const editCrossfadeHandler = planHandler("edit_crossfade");
export const editSetTransitionHandler = planHandler("edit_set_transition");
export const editSetTransformHandler = planHandler("edit_set_transform");
export const editStyleTextHandler = planHandler("edit_style_text");
export const editStyleCaptionsHandler = planHandler("edit_style_captions");
export const editRemoveCaptionsHandler = planHandler("edit_remove_captions");
export const editCaptionPresetHandler = planHandler("edit_caption_preset");
export const editSetAudioHandler = planHandler("edit_set_audio");
export const editSeparateSoundHandler = planHandler("edit_separate_sound");
export const editSetImageMotionHandler = planHandler("edit_set_image_motion");
export const editSetEffectsHandler = planHandler("edit_set_effects");
export const editMakeCutHandler = planHandler("edit_make_cut");
export const editAdjustCutHandler = planHandler("edit_adjust_cut");
export const editCutRangeHandler = planHandler("edit_cut_range");
export const editInsertGapHandler = planHandler("edit_insert_gap");
export const editReorderShotsHandler = planHandler("edit_reorder_shots");
export const editSetSpeedHandler = planHandler("edit_set_speed");
export const editFreezeFrameHandler = planHandler("edit_freeze_frame");
export const editKeyframesHandler = planHandler("edit_keyframes");
export const editPunchInHandler = planHandler("edit_punch_in");
export const editSplitScreenHandler = planHandler("edit_split_screen");
export const editSetRegionHandler = planHandler("edit_set_region");
export const editSetLevelsHandler = planHandler("edit_set_levels");
export const editDuckHandler = planHandler("edit_duck");
export const editSetMarkersHandler = planHandler("edit_set_markers");
export const editFitToBeatsHandler = planHandler("edit_fit_to_beats");
export const editSetFinishHandler = planHandler("edit_set_finish");

/** The real size of a clip's file, for a timeline saved before it kept one. */
const mediaSize = async (ctx: ToolContext, row: Record<string, unknown>) => {
  const project = await getProjectForUser(ctx.userId, projectIdOf(row, ctx));
  const item = project ? findItem(project.timeline, text(row.itemId))?.item : null;
  const asset = project && item && "assetId" in item ? assetById(project.timeline, item.assetId) : null;
  if (!asset || (asset.width && asset.height)) return null;
  const url = await directAssetUrl(ctx.userId, asset.source);
  const probe = url ? await probeFile(url).catch(() => null) : null;
  return probe?.width && probe.height ? { mediaWidth: probe.width, mediaHeight: probe.height } : null;
};

export const editCropHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const size = projectIdOf(row, ctx) && row.reset !== true ? await mediaSize(ctx, row) : null;
  return runPlan(ctx, { ...row, ...size }, EDIT_BUILDERS.edit_crop);
};

const musicAsset = async (ctx: ToolContext, row: Record<string, unknown>, durationInFrames: number): Promise<Asset | { error: string }> => {
  const songId = text(row.songId);
  if (songId) {
    const draft = await readSongDraft(ctx.userId, songId);
    if (!draft) return { error: "That song was not found." };
    return {
      id: crypto.randomUUID(),
      kind: "audio",
      source: { type: "song", songId: draft.id },
      name: "Song",
      durationInFrames: Math.max(1, Math.round(draft.seconds * FPS)),
      width: null,
      height: null,
    };
  }
  const key = text(row.mediaKey) || ctx.attachedMedia.find((item) => item.kind === "audio")?.key;
  if (!key) return { error: "Pass a song id, or attach an audio file." };
  if (!isOwnedUploadKey(ctx.userId, key)) return { error: "That audio file is not in your library." };
  // The file's own length is what counts: a wrong one plays past its end, or cuts it short.
  const seconds = (await probeUpload(key).catch(() => null))?.durationSec || numberOf(row.seconds);
  return {
    id: crypto.randomUUID(),
    kind: "audio",
    source: { type: "upload", key },
    name: "Audio",
    durationInFrames: Math.max(1, seconds ? Math.round(seconds * FPS) : durationInFrames),
    width: null,
    height: null,
  };
};

export const editSetVolumeHandler = planHandler("edit_set_volume");

const captionLines = async (ctx: ToolContext, sourceVideoId: string | null, durationSec: number) => {
  if (sourceVideoId) {
    const video = await getVideoForUser(ctx.userId, sourceVideoId);
    const scenes = video?.plan?.scenes ?? [];
    const spoken = scenes.filter((scene) => scene.narration.trim());
    if (spoken.length > 0) {
      let start = 0;
      return scenes.map((scene) => {
        const line = { text: scene.narration.trim(), startSec: start, endSec: start + scene.durationSec };
        start += scene.durationSec;
        return line;
      }).filter((line) => line.text);
    }
    const bytes = await readVideoMedia(`${sourceVideoId}.mp4`);
    if (bytes && bytes.byteLength <= MAX_TRANSCRIPT_BYTES) {
      const dataUrl = `data:video/mp4;base64,${Buffer.from(bytes).toString("base64")}`;
      const transcript = await transcribeMedia(dataUrl, "video/mp4");
      return captionLinesFromTranscript(transcript, video?.length || durationSec);
    }
  }
  return [];
};

export const editAddCaptionsHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const projectId = projectIdOf(row, ctx);
  if (!projectId) return { error: "This chat has no video project yet." };
  const current = await getProjectForUser(ctx.userId, projectId);
  if (!current) return { error: "That project was not found." };
  const lines = await captionLines(ctx, spokenVideoId(current), timelineDurationInFrames(current.timeline) / FPS);
  if (lines.length === 0) return { error: "There's no speech to caption. Add titles with edit_add_text." };
  return runEdit(ctx, row, "Added captions.", (timeline) => addCaptionsEdit(timeline, lines));
};

const probeUpload = async (key: string) => {
  try {
    return await probeFile(await signedGetUrl(key, 600));
  } catch (error) {
    // Only the words: the error itself can hold the signed link to the file.
    console.error("Could not probe an upload", error instanceof Error ? error.message : "");
    return null;
  }
};

/** Builds the asset for edit_add_media from an upload key or a finished video. */
const mediaAsset = async (ctx: ToolContext, row: Record<string, unknown>): Promise<Asset | { error: string }> => {
  const videoId = text(row.videoId);
  if (videoId) {
    const video = await getVideoForUser(ctx.userId, videoId);
    if (!video || video.status !== "ready") return { error: "That video was not found, or it isn't ready." };
    if (!(await hasFootage(video.id))) return { error: "That video has no filmed file to place on a timeline." };
    const size = dimensionsFor(video.format);
    return {
      id: crypto.randomUUID(),
      kind: "video",
      source: { type: "video", videoId: video.id },
      name: video.title || "Video",
      durationInFrames: Math.max(1, Math.round((video.length || 5) * FPS)),
      width: size.width,
      height: size.height,
    };
  }
  const key = text(row.mediaKey);
  if (!key) return { error: "Pass a mediaKey from list_uploads or import_media_from_url, or a videoId." };
  if (!isOwnedUploadKey(ctx.userId, key)) return { error: "That file is not in your uploads." };
  const kind = isImageKey(key) ? "image" : isAudioKey(key) ? "audio" : isVideoKey(key) ? "video" : null;
  if (!kind) return { error: "That upload is not a picture, audio, or video file." };
  const given = numberOf(row.durationSec);
  const probe = kind === "image" && given != null ? null : await probeUpload(key);
  const seconds = kind === "image" ? null : probe?.durationSec || given || null;
  if (kind !== "image" && seconds == null) return { error: "Couldn't read that file's length. Pass durationSec." };
  return {
    id: crypto.randomUUID(),
    kind,
    source: { type: "upload", key },
    name: kind === "image" ? "Picture" : kind === "audio" ? "Audio" : "Clip",
    durationInFrames: seconds == null ? null : Math.max(1, Math.round(seconds * FPS)),
    width: probe?.width ?? null,
    height: probe?.height ?? null,
  };
};

/** The edits that place a file: it has to be found before the timeline can change. */
const FILE_EDITS: Record<
  FileEdit,
  {
    find: (ctx: ToolContext, row: Record<string, unknown>, durationInFrames: number) => Promise<Asset | { error: string }>;
    plan: (asset: Asset, row: Record<string, unknown>) => EditPlan;
  }
> = {
  edit_add_music: {
    find: musicAsset,
    plan: (asset, row) => {
      const role = row.role === "sfx" ? "sfx" : "music";
      return {
        summary: role === "sfx" ? "Added a sound effect." : "Added music under the video.",
        edit: (timeline) =>
          addMusicEdit(timeline, asset, {
            startSec: numberOf(row.startSec),
            volume: numberOf(row.volume),
            fadeInSec: numberOf(row.fadeInSec),
            fadeOutSec: numberOf(row.fadeOutSec),
            durationSec: numberOf(row.durationSec),
            sourceStartSec: numberOf(row.sourceStartSec),
            role,
          }),
      };
    },
  },
  edit_add_media: {
    find: mediaAsset,
    plan: (asset, row) => ({
      summary: `Added ${asset.kind === "image" ? "a picture" : asset.kind === "audio" ? "a sound" : "a clip"}.`,
      edit: (timeline) =>
        addMediaEdit(timeline, asset, {
          startSec: numberOf(row.startSec),
          durationSec: numberOf(row.durationSec),
          trackId: text(row.trackId) || undefined,
          role: row.role === "music" || row.role === "sfx" || row.role === "voice" ? row.role : undefined,
          sourceStartSec: numberOf(row.sourceStartSec),
          placement: row.placement === "end" || row.placement === "over" || row.placement === "insert" ? row.placement : undefined,
        }),
    }),
  },
  /** Swaps a clip's file and keeps its place, its length and how it looks. */
  edit_replace_media: {
    find: mediaAsset,
    plan: (asset, row) => ({
      summary: "Replaced the clip's file.",
      edit: (timeline) => replaceMediaEdit(timeline, asset, { itemId: text(row.itemId), sourceStartSec: numberOf(row.sourceStartSec) }),
    }),
  },
};
const isFileEdit = (tool: string): tool is FileEdit => tool in FILE_EDITS;

const fileHandler =
  (name: FileEdit): ToolHandler =>
  async (input, ctx) => {
    const row = asRecord(input);
    const projectId = projectIdOf(row, ctx);
    if (!projectId) return { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
    const current = await getProjectForUser(ctx.userId, projectId);
    if (!current) return { error: "That project was not found." };
    const asset = await FILE_EDITS[name].find(ctx, row, timelineDurationInFrames(current.timeline));
    return "error" in asset ? asset : runPlan(ctx, row, () => FILE_EDITS[name].plan(asset, row));
  };

export const editAddMusicHandler = fileHandler("edit_add_music");
export const editAddMediaHandler = fileHandler("edit_add_media");
export const editReplaceMediaHandler = fileHandler("edit_replace_media");

/** Mistakes and rhythm, read from the timeline alone. */
export const editCheckHandler: ToolHandler = async (input, ctx) => {
  const projectId = projectIdOf(asRecord(input), ctx);
  if (!projectId) return { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
  const project = await getProjectForUser(ctx.userId, projectId);
  if (!project) return { error: "That project was not found." };
  const check = checkEdit(project.timeline);
  const count = (severity: string) => check.issues.filter((issue) => issue.severity === severity).length;
  return {
    projectId: project.id,
    version: project.version,
    passed: count("error") === 0,
    counts: { errors: count("error"), warnings: count("warning"), tips: count("tip") },
    ...check,
    next: count("error")
      ? "Fix the errors, then check again."
      : "Nothing is broken. This can't judge the pictures or the mix: use edit_review to see and hear it before you export.",
  };
};

export const editBatchHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const ops = Array.isArray(row.ops) ? row.ops : [];
  if (ops.length === 0) return { error: "Pass at least one op." };
  const projectId = projectIdOf(row, ctx);
  const current = projectId ? await getProjectForUser(ctx.userId, projectId) : null;
  if (!current) return { error: "That project was not found. Pass projectId from open_in_editor." };
  const named: Parameters<typeof batchPlan>[0][number][] = [];
  for (const [index, raw] of ops.entries()) {
    const op = asRecord(raw);
    const tool = text(op.tool);
    const args = asRecord(op.args);
    if (isFileEdit(tool)) {
      const asset = await FILE_EDITS[tool].find(ctx, args, timelineDurationInFrames(current.timeline));
      if ("error" in asset) return { error: `Op ${index + 1} (${tool}): ${asset.error}` };
      named.push({ tool, args, build: (filled) => FILE_EDITS[tool].plan(asset, filled) });
    } else if (tool in EDIT_BUILDERS) named.push({ tool: tool as keyof typeof EDIT_BUILDERS, args });
    else return { error: `Op ${index + 1}: ${String(op.tool)} can't run in a batch.` };
  }
  return runPlan(ctx, row, () => batchPlan(named));
};

const projectOrError = (input: unknown, ctx: ToolContext) => {
  const projectId = projectIdOf(asRecord(input), ctx);
  return projectId ? { projectId } : { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
};

export const editUndoHandler: ToolHandler = async (input, ctx) => {
  const target = projectOrError(input, ctx);
  if ("error" in target) return target;
  const outcome = await undoLastEditForUser(ctx.userId, target.projectId);
  if (outcome.result === "missing") return { error: "That project was not found." };
  if (outcome.result === "empty") return { error: "There is no agent edit to undo." };
  if (outcome.result === "moved") {
    return { error: `The timeline changed after “${outcome.reason}”. Use edit_list_revisions and edit_restore_revision to go back.` };
  }
  return { project: outcome.project, changedItemIds: [], summary: `Undid: ${outcome.reason}` };
};

export const editListRevisionsHandler: ToolHandler = async (input, ctx) => {
  const target = projectOrError(input, ctx);
  if ("error" in target) return target;
  const revisions = await listRevisionsForUser(ctx.userId, target.projectId);
  if (!revisions) return { error: "That project was not found." };
  return {
    note: "Each revision is the timeline as it was before the change in replacedBy.",
    revisions: revisions.map((revision) => ({
      id: revision.id,
      version: revision.version,
      replacedBy: revision.reason,
      savedAt: revision.createdAt,
    })),
  };
};

export const editRestoreRevisionHandler: ToolHandler = async (input, ctx) => {
  const target = projectOrError(input, ctx);
  if ("error" in target) return target;
  const project = await restoreRevisionForUser(ctx.userId, target.projectId, text(asRecord(input).revisionId));
  if (!project) return { error: "That revision was not found. Use an id from edit_list_revisions." };
  return { project, changedItemIds: [], summary: "Restored an earlier version." };
};

export const editRevertToOriginalHandler: ToolHandler = async (input, ctx) => {
  const target = projectOrError(input, ctx);
  if ("error" in target) return target;
  const project = await revertProjectForUser(ctx.userId, target.projectId);
  if (!project) return { error: "This project has no source video to go back to." };
  return { project, changedItemIds: [], summary: "Reverted to the original video. edit_undo brings the edits back." };
};

const shotInput = (row: Record<string, unknown>) => ({
  script: text(row.script),
  modelId: text(row.model) || undefined,
  plan: Array.isArray(row.plan)
    ? (row.plan as Record<string, unknown>[]).map((shot) => ({
        shot: text(shot.shot),
        seconds: numberOf(shot.seconds) ?? 0,
        sound: text(shot.sound),
        hold: numberOf(shot.hold) ?? 0,
        ...(numberOf(shot.soundAt) != null ? { soundAt: numberOf(shot.soundAt)! } : {}),
      }) satisfies AddedShotPlan)
    : undefined,
});

const shotError = (error: unknown, fallback: string) => {
  if (error instanceof AddShotError || (error instanceof Error && "status" in error)) return { error: error.message === "Not found." ? "That project was not found." : error.message };
  console.error(fallback, error);
  return { error: fallback };
};

export const editPlanShotsHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const projectId = projectIdOf(row, ctx);
  if (!projectId) return { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
  try {
    return await planAddedShots(ctx.userId, projectId, shotInput(row));
  } catch (error) {
    return shotError(error, "Couldn't plan the shots.");
  }
};

export const editAddShotHandler: ToolHandler = async (input, ctx) => {
  const row = asRecord(input);
  const projectId = projectIdOf(row, ctx);
  if (!projectId) return { error: "This chat has no video project yet. Pass projectId from open_in_editor." };
  try {
    const { jobId, credits } = await filmAddedShots(ctx.userId, projectId, shotInput(row));
    return { jobId, credits, status: "queued", next: "Poll get_video with this jobId. When it's ready, the shots are already at the end of the timeline." };
  } catch (error) {
    return shotError(error, "Couldn't film the shots.");
  }
};
