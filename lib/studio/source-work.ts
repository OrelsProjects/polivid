import "server-only";
import { queueVideoFromInput } from "@/lib/video/create-request";
import { suggestConcepts } from "./concepts";
import type { SavedConcept } from "./source-types";
import { getSource, saveSourceConcepts } from "./sources";

/** What the Studio page and agents do with a saved source, without a browser session. */

export class SourceError extends Error {
  constructor(
    readonly status: 400 | 404,
    message: string,
  ) {
    super(message);
  }
}

const sourceOrThrow = async (userId: string, id: string) => {
  const source = await getSource(userId, id);
  if (!source) throw new SourceError(404, "That source is not in your library.");
  return source;
};

/** Fresh concepts for a source. Ones that already have a video are kept. */
export const suggestForSource = async (userId: string, id: string) => {
  const source = await sourceOrThrow(userId, id);
  const fresh = await suggestConcepts(source.body);
  const kept = source.concepts.filter((concept) => concept.videoId);
  return saveSourceConcepts(userId, id, [...kept, ...fresh]);
};

/** The video a concept becomes. Shared with pricing, so the price quoted is for what gets made. */
export const conceptVideoInput = (concept: SavedConcept) => ({
  prompt: concept.script || concept.title,
  format: "9:16",
  length: 30,
  mode: "motion-graphics",
  tier: "pro",
});

/** The chosen concepts that don't have a video yet. */
export const conceptsToMake = async (userId: string, id: string, conceptIds: readonly string[]) => {
  const source = await sourceOrThrow(userId, id);
  const chosen = source.concepts.filter((concept) => conceptIds.includes(concept.id) && !concept.videoId);
  if (chosen.length === 0) throw new SourceError(400, "Select a concept that does not already have a video.");
  return { source, chosen };
};

/** Queues one video per chosen concept and links each to its concept. */
export const queueSourceVideos = async (userId: string, id: string, conceptIds: readonly string[]) => {
  const { source, chosen } = await conceptsToMake(userId, id, conceptIds);
  const jobIds: string[] = [];
  let saved = source;
  try {
    for (const concept of chosen) {
      const { jobId } = await queueVideoFromInput(userId, conceptVideoInput(concept));
      concept.videoId = jobId;
      jobIds.push(jobId);
    }
  } finally {
    // Saved even when a later one fails, so a video that did start isn't made twice.
    if (jobIds.length > 0) saved = (await saveSourceConcepts(userId, id, source.concepts)) ?? source;
  }
  return { source: saved, jobIds };
};
