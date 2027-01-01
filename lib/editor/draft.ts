import type { Timeline } from "./schema";

export const MAX_EDIT_TITLE = 200;

const DRAFT_SUFFIX = / \(draft(?: \d+)?\)$/;

/** A name for a copy of an edit that none of the person's other edits has: "Title (draft)", then "Title (draft 2)". */
export const draftTitle = (title: string, taken: readonly string[]) => {
  const used = new Set(taken);
  const base = title.trim().replace(DRAFT_SUFFIX, "") || "Untitled edit";
  for (let number = 1; ; number += 1) {
    const suffix = number === 1 ? " (draft)" : ` (draft ${number})`;
    const name = `${base.slice(0, MAX_EDIT_TITLE - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(name)) return name;
  }
};

/**
 * The video whose words an edit's captions come from: the one the edit was opened from, or, for a
 * draft, which belongs to no video, the one its main track starts with.
 */
export const spokenVideoId = (edit: { sourceVideoId: string | null; timeline: Timeline }): string | null => {
  if (edit.sourceVideoId) return edit.sourceVideoId;
  const clips = edit.timeline.tracks.find((track) => track.kind === "visual")?.items.filter((item) => item.kind === "video") ?? [];
  const first = [...clips].sort((a, b) => a.from - b.from)[0];
  const source = first && edit.timeline.assets.find((asset) => asset.id === first.assetId)?.source;
  return source?.type === "video" ? source.videoId : null;
};
