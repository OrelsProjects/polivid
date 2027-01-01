import "server-only";
import { CALLS_NOTE, chapterMarkdown, entryMarkdown, PLAYBOOK, PLAYBOOK_INTRO, playbookContents, playbookEntry, searchPlaybook } from "@/lib/playbook";
import type { ToolHandler } from "@/lib/tools/types";
import { asRecord, text } from "./support";

/** Full text for the best few, and a name for the rest, so a search stays short. */
const FULL_RESULTS = 3;

export const readEditingPlaybookHandler: ToolHandler = async (input) => {
  const data = asRecord(input);
  const topics = Array.isArray(data.topics) ? data.topics.map(text).filter(Boolean) : [];
  const chapterId = text(data.chapter);
  const query = text(data.search);

  if (topics.length > 0) {
    const found = topics.map((topic) => playbookEntry(topic) ?? searchPlaybook(topic, 1)[0] ?? null);
    const missing = topics.filter((_, index) => !found[index]);
    const entries = [...new Set(found.filter((entry) => entry !== null))];
    if (entries.length === 0) return { error: `Nothing in the playbook is called ${missing.join(", ")}. Call this with no arguments for the list of topics, or use search.` };
    return { playbook: entries.map(entryMarkdown).join("\n\n"), reading: CALLS_NOTE, ...(missing.length ? { notFound: missing } : {}) };
  }

  if (chapterId) {
    const chapter = PLAYBOOK.find((row) => row.id === chapterId);
    if (!chapter) return { error: `No chapter ${chapterId}. Chapters: ${PLAYBOOK.map((row) => row.id).join(", ")}.` };
    return { playbook: chapterMarkdown(chapter), reading: CALLS_NOTE };
  }

  if (query) {
    const entries = searchPlaybook(query);
    if (entries.length === 0) return { results: [], next: "Nothing matched. Try one or two plain words, or call this with no arguments for the list of topics." };
    return {
      playbook: entries.slice(0, FULL_RESULTS).map(entryMarkdown).join("\n\n"),
      alsoMatching: entries.slice(FULL_RESULTS).map((entry) => `${entry.id}: ${entry.title}`),
      reading: CALLS_NOTE,
    };
  }

  return {
    about: PLAYBOOK_INTRO,
    chapters: playbookContents(),
    next: "Start with topics working-loop and which-transition, then the chapter scenes or short-form for the kind of video. Read the topic of a cut before you make it for the first time.",
  };
};
