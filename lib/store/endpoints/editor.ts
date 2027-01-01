import type { Timeline } from "@/lib/editor/schema";
import type { EditProjectView } from "@/lib/editor/types";
import { api } from "../api";

export type SaveEditProjectBody = { id: string; title: string; version: number; timeline: Timeline };

/** One shot to add at the end of an edit, as planned. `say` is the line said over it, if any. */
export type AddedShot = { shot: string; seconds: number; sound: string; soundAt?: number; hold: number; say: string };
export type AddedShotsPlan = { kind: "skit" | "motion"; modelId: string; seconds: number; credits: number; shots: AddedShot[] };
type AddShotsBody = { id: string; script: string; model?: string };

export const editorApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Creates an edit project, from a finished video when `videoId` is set, and resolves to its id. */
    createEditProject: build.mutation<string, string | undefined>({
      query: (videoId) => ({ url: "editor/projects", method: "POST", body: videoId ? { videoId } : {} }),
      transformResponse: (body: { id: string }) => body.id,
    }),
    saveEditProject: build.mutation<EditProjectView, SaveEditProjectBody>({
      query: ({ id, ...body }) => ({ url: `editor/projects/${id}`, method: "PUT", body }),
    }),
    /** Keeps a cut as a new edit, and resolves to its id. */
    saveEditDraft: build.mutation<string, { id: string; title: string; timeline: Timeline }>({
      query: ({ id, title, timeline }) => ({ url: `editor/projects/${id}/draft`, method: "POST", body: { title, timeline } }),
      transformResponse: (body: { id: string }) => body.id,
    }),
    revertEditProject: build.mutation<EditProjectView, string>({
      query: (id) => ({ url: `editor/projects/${id}/revert`, method: "POST" }),
    }),
    /** Starts an MP4 render. Resolves to the new job, or the one already running for this edit. */
    exportEditProject: build.mutation<
      { jobId: string; resumed: boolean; original: boolean },
      string | { id: string; force?: boolean }
    >({
      query: (arg) => {
        const { id, force } = typeof arg === "string" ? { id: arg, force: false } : arg;
        return { url: `editor/projects/${id}/export`, method: "POST", ...(force ? { body: { force: true } } : {}) };
      },
      transformResponse: (body: { jobId: string; resumed?: boolean; original?: boolean }) => ({
        jobId: body.jobId,
        resumed: body.resumed === true,
        original: body.original === true,
      }),
      invalidatesTags: ["ActiveJobs", "Credits"],
    }),
    /** Plans and prices new shots for the end of an edit. Nothing is filmed or charged. */
    planEditShots: build.mutation<AddedShotsPlan, AddShotsBody>({
      query: ({ id, ...body }) => ({ url: `editor/projects/${id}/shots`, method: "POST", body: { action: "plan", ...body } }),
    }),
    /** Films planned shots. The finished video is added to the end of the edit's main track on the server. */
    filmEditShots: build.mutation<{ jobId: string; credits: number }, AddShotsBody & { plan?: Omit<AddedShot, "say">[] }>({
      query: ({ id, ...body }) => ({ url: `editor/projects/${id}/shots`, method: "POST", body: { action: "film", ...body } }),
      invalidatesTags: ["ActiveJobs", "Credits"],
    }),
    /** Remembers a finished render so the next Export click can download it. */
    rememberEditExport: build.mutation<
      { videoId: string; version: number },
      { id: string; videoId: string; version: number }
    >({
      query: ({ id, ...body }) => ({ url: `editor/projects/${id}/export`, method: "POST", body }),
    }),
  }),
});

export const {
  useCreateEditProjectMutation,
  useSaveEditProjectMutation,
  useRevertEditProjectMutation,
  useSaveEditDraftMutation,
  useExportEditProjectMutation,
  useRememberEditExportMutation,
  usePlanEditShotsMutation,
  useFilmEditShotsMutation,
} = editorApi;
