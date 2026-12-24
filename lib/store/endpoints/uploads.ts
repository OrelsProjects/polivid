import { uploadFileName } from "@/lib/storage/upload-key";
import { UPLOAD_PART_BYTES, uploadPartCount, uploadSizeProblem } from "@/lib/uploads/limits";
import { api } from "../api";

export type LibraryUpload = {
  key: string;
  url: string;
  kind: "image" | "video" | "audio" | "file";
  uploadedAt: string | null;
};

/** `image` lists pictures only; `all` adds audio and video. */
export type UploadListKind = "image" | "all";

const UPLOAD_LIST_KINDS: UploadListKind[] = ["image", "all"];

export const uploadsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getUploads: build.query<LibraryUpload[], UploadListKind>({
      query: (kind) => ({ url: "uploads", params: kind === "all" ? { kind } : undefined }),
      transformResponse: (body: { uploads?: LibraryUpload[] }) => body.uploads ?? [],
      providesTags: ["Upload"],
    }),
    /** Saves a file and resolves to its upload key. One too big for a single request goes up in pieces. */
    uploadFile: build.mutation<string, File>({
      queryFn: async (file, _api, _options, request) => {
        const problem = uploadSizeProblem(file);
        if (problem) return { error: { status: 400, data: { error: problem } } };
        const keyFrom = (data: unknown) => {
          const { mediaKey, imageKey } = (data ?? {}) as { mediaKey?: string; imageKey?: string };
          return { data: mediaKey ?? imageKey ?? "" };
        };

        const parts = uploadPartCount(file.size);
        if (parts === 1) {
          const body = new FormData();
          body.set("file", file);
          const saved = await request({ url: "uploads", method: "POST", body });
          return saved.error ? { error: saved.error } : keyFrom(saved.data);
        }

        const uploadId = crypto.randomUUID();
        for (let part = 0; part < parts; part += 1) {
          const sent = await request({
            url: "uploads/parts",
            method: "PUT",
            params: { uploadId, part },
            headers: { "Content-Type": "application/octet-stream" },
            body: file.slice(part * UPLOAD_PART_BYTES, (part + 1) * UPLOAD_PART_BYTES),
          });
          if (sent.error) return { error: sent.error };
        }
        const joined = await request({
          url: "uploads/parts",
          method: "POST",
          body: { uploadId, name: file.name, type: file.type, size: file.size },
        });
        return joined.error ? { error: joined.error } : keyFrom(joined.data);
      },
      invalidatesTags: ["Upload"],
    }),
    /** Removes the upload from every cached list right away and restores it if the delete fails. */
    deleteUpload: build.mutation<void, string>({
      query: (key) => ({ url: `uploads/${uploadFileName(key)}`, method: "DELETE" }),
      async onQueryStarted(key, { dispatch, queryFulfilled }) {
        const patches = UPLOAD_LIST_KINDS.map((kind) =>
          dispatch(
            uploadsApi.util.updateQueryData("getUploads", kind, (uploads) =>
              uploads.filter((upload) => upload.key !== key),
            ),
          ),
        );
        await queryFulfilled.catch(() => {
          for (const patch of patches) patch.undo();
        });
      },
    }),
  }),
});

export const { useGetUploadsQuery, useUploadFileMutation, useDeleteUploadMutation } = uploadsApi;
