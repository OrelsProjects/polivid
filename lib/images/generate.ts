import "server-only";
import { randomUUID } from "node:crypto";
import { createImageAdapter, ImageTimeoutError } from "@/lib/production/adapters/images";
import type { AdapterRef } from "@/lib/production/adapters/types";
import { mimeForUploadKey } from "@/lib/production/references";
import { getUpload, putUpload } from "@/lib/storage/s3";
import { imageExtForMime, isImageKey, isOwnedUploadKey, uploadFileUrl, uploadObjectKey } from "@/lib/storage/upload-key";
import type { VideoFormat } from "@/lib/video/schema";
import { generatorName, imageSlugFor, type ImageModelId } from "./models";
import { recordProvenance } from "./provenance-store";

/** Tries after the first. Every try gets the adapter's 90 second window. */
const IMAGE_RETRIES = 2;

const loadPicture = async (userId: string, key: string) => {
  if (!isOwnedUploadKey(userId, key) || !isImageKey(key)) {
    throw new Error("Use a picture from your own library.");
  }
  const file = await getUpload(key);
  return { bytes: file.bytes, mime: file.contentType.startsWith("image/") ? file.contentType : mimeForUploadKey(key) };
};

/**
 * Generates or edits a still and stores it under the person's uploads.
 * Edits pass the source as a subject reference. The image adapter sends subject and style
 * references, and ignores a first-frame role, so that is the path that actually edits.
 */
export const generateImage = async (
  userId: string,
  input: {
    prompt: string;
    format?: VideoFormat;
    referenceKeys?: string[];
    sourceKey?: string;
    /** A person who should appear in a new picture. Does not turn the call into an edit. */
    subjectKey?: string;
    /** More pictures of that same person (other angles), sent as subject references too. */
    moreSubjectKeys?: string[];
    /** Use the faster draft model. Storyboard frames are drafts, so they skip the final-quality model. */
    draft?: boolean;
    /** An image model picked by name. Omitted or "default" keeps the tool's own default. */
    model?: ImageModelId;
  },
) => {
  const refs = [];
  if (input.sourceKey) {
    const source = await loadPicture(userId, input.sourceKey);
    refs.push({ role: "subject_ref" as const, bytes: source.bytes, mime: source.mime });
  } else if (input.subjectKey) {
    const subject = await loadPicture(userId, input.subjectKey);
    refs.push({ role: "subject_ref" as const, bytes: subject.bytes, mime: subject.mime });
    for (const key of input.moreSubjectKeys ?? []) {
      if (key === input.subjectKey) continue;
      const more = await loadPicture(userId, key);
      refs.push({ role: "subject_ref" as const, bytes: more.bytes, mime: more.mime });
    }
  }
  const subjects = new Set([input.subjectKey, ...(input.moreSubjectKeys ?? [])]);
  for (const key of input.referenceKeys ?? []) {
    if (key === input.sourceKey || subjects.has(key)) continue;
    const reference = await loadPicture(userId, key);
    refs.push({ role: "style_ref" as const, bytes: reference.bytes, mime: reference.mime });
  }
  const prompt = input.sourceKey
    ? `Edit this picture. ${input.prompt.trim()} Keep the same person unless the request says otherwise. No text, no watermark, no logo.`
    : input.prompt.trim();
  const saved = await generateStill(userId, {
    modelSlug: imageSlugFor(input.model, input.draft),
    prompt,
    format: input.format ?? "1:1",
    refs,
  });
  return { imageKey: saved.imageKey, url: saved.url, prompt };
};

/**
 * Makes one still from pictures already in memory and saves it as the provider returned it, byte
 * for byte: the key takes the file's own type and nothing is converted. Where it came from is
 * recorded with a hash of those bytes, so Seedance can be sent a Seedream still and nothing else.
 */
export const generateStill = async (
  userId: string,
  input: { modelSlug: string; prompt: string; format: VideoFormat; refs: AdapterRef[] },
) => {
  const request = { modelId: input.modelSlug, prompt: input.prompt, format: input.format, refs: input.refs };
  const adapter = createImageAdapter();
  let job;
  for (let attempt = 0; ; attempt += 1) {
    try {
      job = await adapter.submit(request, randomUUID());
      break;
    } catch (error) {
      if (!(error instanceof ImageTimeoutError) || attempt >= IMAGE_RETRIES) throw error;
    }
  }
  const bytes = job.outputs[0]?.bytes;
  const mime = job.outputs[0]?.mime ?? "image/png";
  if (!bytes || bytes.byteLength === 0) throw new Error(job.error ?? "The picture didn't come back.");
  const contentType = mime.startsWith("image/") ? mime : "image/png";
  const imageKey = uploadObjectKey(userId, imageExtForMime(contentType));
  await putUpload(imageKey, bytes, contentType);
  await recordProvenance({
    key: imageKey,
    userId,
    generator: generatorName(input.modelSlug),
    fromReferences: input.refs.length > 0,
    bytes,
    prompt: input.prompt,
  });
  return { imageKey, url: uploadFileUrl(imageKey), bytes, contentType };
};
