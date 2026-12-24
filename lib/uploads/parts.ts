import "server-only";
import { deleteVideoMedia, putVideoMedia, readVideoMedia } from "@/lib/video/media-store";

/** Pieces of an upload that is still arriving. The user id is in the key, so nobody can join another person's. */
const partKey = (userId: string, uploadId: string, part: number) => `upload-parts/${userId}/${uploadId}/${part}`;

export const saveUploadPart = (userId: string, uploadId: string, part: number, bytes: Uint8Array) =>
  putVideoMedia(partKey(userId, uploadId, part), bytes, "application/octet-stream");

const partKeys = (userId: string, uploadId: string, parts: number) =>
  Array.from({ length: parts }, (_, part) => partKey(userId, uploadId, part));

/** The whole file, or null when a piece is missing or the size isn't what the browser sent. */
export const joinUploadParts = async (userId: string, uploadId: string, parts: number, size: number) => {
  const pieces = await Promise.all(partKeys(userId, uploadId, parts).map((key) => readVideoMedia(key)));
  const file = new Uint8Array(size);
  let offset = 0;
  for (const piece of pieces) {
    if (!piece || offset + piece.byteLength > size) return null;
    file.set(piece, offset);
    offset += piece.byteLength;
  }
  return offset === size ? file : null;
};

export const deleteUploadParts = async (userId: string, uploadId: string, parts: number) => {
  await Promise.all(
    partKeys(userId, uploadId, parts).map((key) =>
      deleteVideoMedia(key).catch((error) => console.error("Could not delete an upload piece", { key, error })),
    ),
  );
};
