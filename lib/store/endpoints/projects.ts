import type { ProjectSummary } from "@/lib/projects/rules";
import { api } from "../api";

export type ProjectList = { projects: ProjectSummary[]; active: string };

const projectOf = (body: { project: ProjectSummary }) => body.project;

export const projectsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getProjects: build.query<ProjectList, void>({ query: () => "projects", providesTags: ["Project"] }),
    createProject: build.mutation<ProjectSummary, string>({
      query: (name) => ({ url: "projects", method: "POST", body: { name } }),
      transformResponse: projectOf,
      invalidatesTags: ["Project"],
    }),
    renameProject: build.mutation<ProjectSummary, { id: string; name: string }>({
      query: ({ id, name }) => ({ url: `projects/${encodeURIComponent(id)}`, method: "PATCH", body: { name } }),
      transformResponse: projectOf,
      invalidatesTags: ["Project"],
    }),
    deleteProject: build.mutation<void, string>({
      query: (id) => ({ url: `projects/${encodeURIComponent(id)}`, method: "DELETE" }),
      invalidatesTags: ["Project"],
    }),
    copyCharacterToProject: build.mutation<{ characterId: string }, { characterId: string; to: string }>({
      query: ({ characterId, to }) => ({ url: `characters/${encodeURIComponent(characterId)}/copy`, method: "POST", body: { to } }),
      invalidatesTags: ["Project"],
    }),
  }),
});

export const {
  useGetProjectsQuery,
  useCreateProjectMutation,
  useRenameProjectMutation,
  useDeleteProjectMutation,
  useCopyCharacterToProjectMutation,
} = projectsApi;
