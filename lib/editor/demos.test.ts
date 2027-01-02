import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LETTERBOXES } from "@/lib/editor/arrange";
import { BLEND_MODES, IMAGE_MOTIONS, KEY_COLORS, LOOK_IDS, MOVEMENTS, TRANSITION_TYPES } from "@/lib/editor/schema";
import { PLAYBOOK, PLAYBOOK_ENTRIES } from "@/lib/playbook";
import { momentOf, roundOf, SLOW_RATE, type Film } from "@/components/demos/film";
import { joined, OPTION_FILMS } from "@/components/demos/films/options";
import { TOPIC_FILMS } from "@/components/demos/films/topics";
import { Stage } from "@/components/demos/stage";
import { TimelineStrip } from "@/components/demos/timeline-strip";

const ALL: [string, Film][] = [...Object.entries(OPTION_FILMS), ...Object.entries(TOPIC_FILMS)];

test("every choice in the editor has a demo", () => {
  const wanted = {
    transition: TRANSITION_TYPES,
    look: LOOK_IDS,
    movement: MOVEMENTS,
    camera: IMAGE_MOTIONS,
    blend: BLEND_MODES,
    key: KEY_COLORS,
    bars: Object.keys(LETTERBOXES),
  };
  for (const [kind, ids] of Object.entries(wanted)) for (const id of ids) assert.ok(OPTION_FILMS[`${kind}-${id}`], `${kind}-${id}`);
});

test("every topic demo belongs to a topic, and every cut, transition and trim has one", () => {
  const ids = new Set(PLAYBOOK_ENTRIES.map((entry) => entry.id));
  for (const id of Object.keys(TOPIC_FILMS)) assert.ok(ids.has(id), id);
  const words = new Set(["which-transition", "flash-safety", "choose-a-trim", "trim-sums"]);
  for (const chapter of PLAYBOOK.filter(({ id }) => ["cuts", "transitions", "trims"].includes(id))) {
    for (const entry of chapter.entries) assert.ok(words.has(entry.id) || TOPIC_FILMS[entry.id], entry.id);
  }
});

test("every demo draws at every moment, and says something at the right time", () => {
  for (const [id, film] of ALL) {
    assert.ok(film.says.length > 5 && film.says.length < 110, `${id} says too much or too little`);
    assert.ok(film.poster >= 0 && film.poster < film.seconds, `${id} poster`);
    assert.ok(film.trim || film.shots.length > 0, `${id} shows nothing`);
    for (const [at] of film.notes ?? []) assert.ok(at >= 0 && at < film.seconds, `${id} note at ${at}`);
    for (const part of [0, 0.3, 0.5, 0.7, 0.99]) {
      const html = renderToStaticMarkup(createElement(Stage, { film, t: part * film.seconds, width: 200 })) + renderToStaticMarkup(createElement(TimelineStrip, { film, t: part * film.seconds }));
      assert.doesNotMatch(html, /NaN|undefined|Infinity/, `${id} at ${part}`);
    }
  }
});

test("a page demo with flickering light waits to be played", () => {
  const flickering = /"movement":"(flicker|strobe|glitch)"/;
  for (const [id, film] of Object.entries(TOPIC_FILMS)) if (flickering.test(JSON.stringify(film.shots))) assert.ok(film.flickers, id);
  assert.ok(TOPIC_FILMS["other-movements"]!.flickers);
});

test("a demo with a quick part plays it again slowly", () => {
  const film = joined("whip");
  const [from, to] = film.slow!;
  assert.ok(roundOf(film) > film.seconds * 2);
  assert.deepEqual(momentOf(film, 1), { t: 1, slowed: false });
  const middle = momentOf(film, film.seconds + from + (to - from) / 2 / SLOW_RATE);
  assert.ok(middle.slowed && Math.abs(middle.t - (from + to) / 2) < 1e-6);
  const after = momentOf(film, roundOf(film) - 0.1);
  assert.ok(!after.slowed && Math.abs(after.t - (film.seconds - 0.1)) < 1e-6);
});
