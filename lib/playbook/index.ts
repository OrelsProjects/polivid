/**
 * The editing playbook: what every cut, transition and trim is for, and the exact tool calls that make it.
 * The public page, its plain-text copy, the MCP resource and read_editing_playbook all read from here.
 */
import { AI_FOOTAGE } from "./chapters/ai-footage";
import { CONTINUITY } from "./chapters/continuity";
import { CUTS } from "./chapters/cuts";
import { LAYERS } from "./chapters/layers";
import { PACE } from "./chapters/pace";
import { PICTURE } from "./chapters/picture";
import { REVIEW } from "./chapters/review";
import { SCENES } from "./chapters/scenes";
import { SHORT_FORM } from "./chapters/short-form";
import { SOUND } from "./chapters/sound";
import { SPEED_AND_MOVEMENT } from "./chapters/speed-and-movement";
import { START } from "./chapters/start";
import { STRUCTURE } from "./chapters/structure";
import { TEXT } from "./chapters/text";
import { TRANSITIONS_CHAPTER } from "./chapters/transitions";
import { TRIMS } from "./chapters/trims";
import { WHERE_TO_CUT } from "./chapters/where-to-cut";
import type { PlaybookChapter, PlaybookEntry } from "./types";

export type { PlaybookCall, PlaybookChapter, PlaybookEntry, PlaybookTable } from "./types";

export const PLAYBOOK_PATH = "/ai-playbook";
export const PLAYBOOK_TEXT_PATH = "/ai-playbook/playbook.md";

export const PLAYBOOK: readonly PlaybookChapter[] = [
  START,
  WHERE_TO_CUT,
  CUTS,
  TRANSITIONS_CHAPTER,
  TRIMS,
  CONTINUITY,
  PACE,
  SPEED_AND_MOVEMENT,
  SOUND,
  PICTURE,
  LAYERS,
  TEXT,
  STRUCTURE,
  SCENES,
  SHORT_FORM,
  AI_FOOTAGE,
  REVIEW,
];

export const PLAYBOOK_ENTRIES: readonly PlaybookEntry[] = PLAYBOOK.flatMap((chapter) => chapter.entries);

const BY_ID = new Map(PLAYBOOK_ENTRIES.map((entry) => [entry.id, entry]));
export const playbookEntry = (id: string) => BY_ID.get(id) ?? null;

/** All the words of an entry, for search. */
export const entryWords = (entry: PlaybookEntry) =>
  [
    entry.title,
    ...(entry.also ?? []),
    entry.what,
    entry.feel,
    entry.use,
    entry.avoid,
    ...(entry.how ?? []),
    entry.timing,
    ...(entry.mistakes ?? []),
    entry.example,
    ...(entry.points ?? []),
    ...(entry.table ? [...entry.table.head, ...entry.table.rows.flat()] : []),
    entry.basis,
    ...(entry.calls ?? []).flatMap((call) => [call.tool, JSON.stringify(call.args)]),
  ]
    .filter(Boolean)
    .join(" ");

const words = (text: string) => text.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words that say nothing about the topic someone is after. */
const FILLER = new Set("a an and are at by do does for from how i in is it make my of on or the this to use video want what when which with".split(" "));

/** How well one search word fits a list of words: whole word best, then a shared start of four letters or more. */
const fit = (term: string, among: readonly string[]) => {
  if (among.includes(term)) return 1;
  return term.length >= 4 && among.some((word) => word.length >= 4 && (word.startsWith(term) || term.startsWith(word))) ? 0.6 : 0;
};

/** Hyphens and spaces don't count: "J cut", "J-cut" and "jcut" are one name. */
const plain = (text: string) => words(text).join("");

const indexed = PLAYBOOK_ENTRIES.map((entry) => ({
  entry,
  called: [entry.title, entry.id, ...(entry.also ?? [])].map(plain),
  names: words([entry.title, entry.id, ...(entry.also ?? [])].join(" ")),
  about: words([entry.what, entry.use, entry.feel].filter(Boolean).join(" ")),
  all: [...new Set(words(entryWords(entry)))],
}));

/** Best matches first. An exact name wins; otherwise an entry has to have at least half of the words searched for. */
export const searchPlaybook = (query: string, limit = 8): PlaybookEntry[] => {
  const asked = [...new Set(words(query))];
  const terms = asked.filter((word) => !FILLER.has(word));
  const wanted = terms.length > 0 ? terms : asked;
  if (wanted.length === 0) return [];
  const name = plain(query);
  return indexed
    .map((row) => {
      const scores = wanted.map((term) => 10 * fit(term, row.names) + 3 * fit(term, row.about) + fit(term, row.all));
      const found = scores.filter((score) => score > 0).length;
      const named = row.called.includes(name);
      return { entry: row.entry, keep: named || found >= wanted.length / 2, score: (named ? 1000 : 0) + (scores.reduce((sum, score) => sum + score, 0) * found) / wanted.length };
    })
    .filter(({ keep }) => keep)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => entry);
};

const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");
const list = (items: readonly string[], mark: (index: number) => string) => items.map((item, index) => `${mark(index)} ${item}`).join("\n");

/** One entry as Markdown, the form agents read. */
export const entryMarkdown = (entry: PlaybookEntry) => {
  const blocks: (string | 0 | undefined)[] = [
    `### ${entry.title}`,
    `id: ${entry.id} · ${entry.level}${entry.also?.length ? ` · also called ${entry.also.join(", ")}` : ""}`,
    entry.what,
    entry.feel && `**Feels like:** ${entry.feel}`,
    entry.use && `**Use it for:** ${entry.use}`,
    entry.avoid && `**Avoid:** ${entry.avoid}`,
    entry.table &&
      [
        `| ${entry.table.head.map(cell).join(" | ")} |`,
        `|${entry.table.head.map(() => "---").join("|")}|`,
        ...entry.table.rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
      ].join("\n"),
    entry.points?.length && list(entry.points, () => "-"),
    entry.how?.length && `**How**\n${list(entry.how, (index) => `${index + 1}.`)}`,
    entry.calls?.length && `**Tool calls**\n\`\`\`\n${entry.calls.map((call) => `${call.tool} ${JSON.stringify(call.args)}`).join("\n")}\n\`\`\``,
    entry.timing && `**Length and amount:** ${entry.timing}`,
    entry.mistakes?.length && `**Common mistakes**\n${list(entry.mistakes, () => "-")}`,
    entry.example && `**Seen in:** ${entry.example}`,
    entry.basis && `**Basis:** ${entry.basis}`,
    entry.related?.length && `**See also:** ${entry.related.join(", ")}`,
  ];
  return blocks.filter(Boolean).join("\n\n");
};

export const chapterMarkdown = (chapter: PlaybookChapter) =>
  [`## ${chapter.title}`, chapter.intro, ...chapter.entries.map(entryMarkdown)].join("\n\n");

export const PLAYBOOK_INTRO =
  "How to edit video with PoliVid's tools: every cut, transition, trim, speed change, sound and text option, what each one does to a viewer, when to use it, and the exact call that makes it. Written for AI agents, and readable by people.";

/** How to read the calls: clip ids are stand-ins. */
export const CALLS_NOTE =
  "In the tool calls, names in capitals (A, B, MUSIC, KEY) stand for real ids from edit_read_timeline, list_uploads, list_my_videos or list_songs. A is the earlier clip and B the later one. Add projectId, the id of the edit, to every edit call. Times are in seconds.";

export const playbookMarkdown = () => ["# The AI editing playbook", PLAYBOOK_INTRO, CALLS_NOTE, ...PLAYBOOK.map(chapterMarkdown)].join("\n\n") + "\n";

/** The table of contents: every chapter, with the id and title of each entry. */
export const playbookContents = () =>
  PLAYBOOK.map((chapter) => ({
    chapter: chapter.id,
    title: chapter.title,
    about: chapter.intro,
    topics: chapter.entries.map((entry) => `${entry.id}: ${entry.title}`),
  }));
