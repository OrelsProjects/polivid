/** Which files a character points at, and how its records are rewritten to point at the copies. No storage or database here. */

type MediaFile = { key: string };
type CopySource = { imageKey: string | null; twinConsentKey: string | null; media: readonly MediaFile[] };

/** Every upload a character needs, once each. */
export const characterFileKeys = (source: CopySource) => [
  ...new Set([source.imageKey, source.twinConsentKey, ...source.media.map((item) => item.key)].filter((key): key is string => Boolean(key))),
];

/** A check that was part-way through on the original starts again on the copy, which has its own files. */
export const copiedCheckState = (state: string | null) => (state === "running" ? "pending" : state);
