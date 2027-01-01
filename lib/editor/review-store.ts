import "server-only";
import { readFile } from "node:fs/promises";
import { deleteVideoMedia, listVideoMediaKeys, putVideoMedia, readVideoMedia } from "@/lib/video/media-store";
import type { ReviewRequest, ReviewResult } from "./review";

/** A review's files sit under its job's id. The website only reads them; the worker makes them. */
const resultKey = (id: string) => `${id}.review.json`;
const sheetKey = (id: string, index: number) => `${id}.review-${index}.jpg`;
const waveKey = (id: string) => `${id}.review-wave.png`;

export const savePictures = async (id: string, sheets: readonly string[], wave: string | null) => {
  for (const [index, sheet] of sheets.entries()) await putVideoMedia(sheetKey(id, index), new Uint8Array(await readFile(sheet)), "image/jpeg");
  if (wave) await putVideoMedia(waveKey(id), new Uint8Array(await readFile(wave)), "image/png");
};

export const saveReviewResult = (id: string, result: ReviewResult) =>
  putVideoMedia(resultKey(id), new TextEncoder().encode(JSON.stringify(result)), "application/json");

export const readReviewResult = async (id: string): Promise<ReviewResult | null> => {
  const bytes = await readVideoMedia(resultKey(id));
  return bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as ReviewResult) : null;
};

/** Takes away what a review that stopped halfway had already saved. */
export const clearReviewFiles = async (id: string) => {
  const keys = await listVideoMediaKeys(id).catch(() => [] as string[]);
  await Promise.all(keys.filter((key) => key.startsWith(`${id}.review`)).map((key) => deleteVideoMedia(key).catch(() => undefined)));
};

/** What to look at, as it was saved on the job. */
export const readReviewRequest = (input: unknown): ReviewRequest | null => {
  const request = input && typeof input === "object" && !Array.isArray(input) ? (input as { review?: unknown }).review : null;
  const of = request && typeof request === "object" ? (request as { of?: unknown }).of : null;
  return of === "edit" || of === "media" ? (request as ReviewRequest) : null;
};

export interface ReviewPicture {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
}

/** The sheets in order, then the waveform. */
export const readReviewPictures = async (id: string): Promise<ReviewPicture[]> => {
  const result = await readReviewResult(id);
  if (!result) return [];
  const sheets = await Promise.all(Array.from({ length: result.sheets }, (_, index) => readVideoMedia(sheetKey(id, index))));
  const wave = result.hasWave ? await readVideoMedia(waveKey(id)) : null;
  return [
    ...sheets.flatMap((bytes) => (bytes ? [{ bytes, mimeType: "image/jpeg" as const }] : [])),
    ...(wave ? [{ bytes: wave, mimeType: "image/png" as const }] : []),
  ];
};
