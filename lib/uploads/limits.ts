/** Upload size limits, shared by the browser (checked before sending) and the server. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 20 * 1024 * 1024;

/**
 * Vercel refuses any request over about 4.5 MB before our code runs. A bigger file is sent in
 * pieces of this size, and the server joins them.
 */
export const UPLOAD_PART_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_PARTS = Math.ceil(MAX_MEDIA_BYTES / UPLOAD_PART_BYTES);

export const uploadPartCount = (size: number) => Math.ceil(size / UPLOAD_PART_BYTES);

/** Why a file can't be uploaded because of its size, or null when it can. */
export const uploadSizeProblem = (file: { name: string; type: string; size: number }) => {
  const image = file.type.startsWith("image/");
  const limit = image ? MAX_IMAGE_BYTES : MAX_MEDIA_BYTES;
  if (file.size <= 0) return `${file.name} is empty.`;
  if (file.size <= limit) return null;
  const megabytes = (file.size / 1024 / 1024).toFixed(1);
  return `${file.name} is ${megabytes} MB. Keep ${image ? "pictures" : "videos and audio"} under ${limit / 1024 / 1024} MB.`;
};
