import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKS } from "@/lib/editor/effects";
import { KEY_COLORS } from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import { toolByName } from "@/lib/tools/registry";
import { PLAYBOOK_CHAPTER_IDS } from "./chapter-ids";
import { PLAYBOOK, PLAYBOOK_ENTRIES, playbookEntry, playbookMarkdown, searchPlaybook, type PlaybookCall } from "./index";

test("ids are unique, and every link leads somewhere", () => {
  const ids = [...PLAYBOOK.map((chapter) => chapter.id), ...PLAYBOOK_ENTRIES.map((entry) => entry.id)];
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), []);
  const broken = PLAYBOOK_ENTRIES.flatMap((entry) => (entry.related ?? []).filter((id) => !playbookEntry(id)).map((id) => `${entry.id} -> ${id}`));
  assert.deepEqual(broken, []);
});

test("the list of chapter names is up to date", () => {
  assert.deepEqual([...PLAYBOOK_CHAPTER_IDS], PLAYBOOK.map((chapter) => chapter.id));
});

test("tables have a cell for every column", () => {
  const uneven = PLAYBOOK_ENTRIES.filter((entry) => entry.table?.rows.some((row) => row.length !== entry.table!.head.length)).map((entry) => entry.id);
  assert.deepEqual(uneven, []);
});

/** Problems with a call, going into batches. */
const problems = (call: PlaybookCall): string[] => {
  const definition = toolByName(call.tool);
  if (!definition) return [`${call.tool} doesn't exist`];
  const parsed = definition.inputSchema.safeParse(call.args);
  const own = parsed.success ? [] : parsed.error.issues.map((issue) => `${call.tool} ${issue.path.join(".")}: ${issue.message}`);
  // A schema drops fields it doesn't know without a word, so a misspelled one would pass.
  const known = Object.keys((definition.inputSchema as unknown as { shape?: Record<string, unknown> }).shape ?? call.args);
  const extra = Object.keys(call.args).filter((key) => !known.includes(key)).map((key) => `${call.tool} has no ${key}`);
  const ops = call.tool === "edit_batch" ? (call.args.ops as PlaybookCall[]).flatMap(problems) : [];
  return [...own, ...extra, ...ops];
};

test("every call in the playbook is one the tools accept", () => {
  const wrong = PLAYBOOK_ENTRIES.flatMap((entry) => (entry.calls ?? []).flatMap((call) => problems(call).map((problem) => `${entry.id}: ${problem}`)));
  assert.deepEqual(wrong, []);
});

test("tools named in the text exist", () => {
  const named = new Set(playbookMarkdown().match(/\b(?:edit|list|get|make|open|export|import|save|analyze)_[a-z_]+\b/g));
  assert.deepEqual([...named].filter((name) => !toolByName(name)), []);
});

test("every transition, look and key color is covered", () => {
  const text = playbookMarkdown();
  const missing = [...Object.keys(TRANSITIONS).map((kind) => `"kind":"${kind}"`), ...Object.keys(LOOKS).filter((look) => look !== "none").map((look) => `| ${look} |`), ...KEY_COLORS]
    .filter((needle) => !text.includes(needle));
  assert.deepEqual(missing, []);
});

test("every free editing tool is shown in use at least once", () => {
  const text = playbookMarkdown();
  const unused = [
    "edit_add_text", "edit_trim", "edit_split", "edit_remove", "edit_move", "edit_add_music", "edit_add_captions", "edit_make_cut", "edit_adjust_cut",
    "edit_cut_range", "edit_insert_gap", "edit_reorder_shots", "edit_set_speed", "edit_freeze_frame", "edit_keyframes", "edit_punch_in", "edit_split_screen",
    "edit_set_region", "edit_set_levels", "edit_duck", "edit_set_markers", "edit_fit_to_beats", "edit_set_finish", "edit_replace_media", "edit_check",
    "edit_review", "analyze_media", "get_edit_review", "edit_separate_sound", "edit_crop", "edit_set_effects", "edit_set_image_motion", "edit_batch", "edit_undo",
  ].filter((name) => !text.includes(`${name} {`) && !text.includes(`"tool":"${name}"`));
  assert.deepEqual(unused, []);
});

test("search finds the obvious topic first", () => {
  const first = (query: string) => searchPlaybook(query)[0]?.id;
  assert.equal(first("j-cut"), "j-cut");
  assert.equal(first("l cut"), "l-cut");
  assert.equal(first("match cut"), "match-cut");
  assert.equal(first("how do I make a trailer"), "trailer-format");
  assert.equal(first("green screen"), "green-screen");
  assert.equal(first("whip pan"), "whip-pan");
  assert.equal(first("jump cut"), "jump-cut");
  assert.equal(first("speed ramp"), "speed-ramp");
  assert.equal(first("Ken Burns"), "still-photo-move");
  assert.equal(first("LUFS"), "loudness");
  assert.ok(searchPlaybook("music is louder than the voice").some((entry) => ["levels-table", "ducking", "sound-problems"].includes(entry.id)));
  assert.deepEqual(searchPlaybook("  "), []);
  assert.deepEqual(searchPlaybook("zzqx"), []);
});
