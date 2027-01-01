import {
  beatGrid,
  duckMusic,
  fitToBeats,
  LETTERBOXES,
  punchIn,
  reorderShots,
  SCREEN_LAYOUTS,
  setFinish,
  setKeyframes,
  setLevels,
  setMarkers,
  setRegion,
  splitScreen,
  type LetterboxName,
  type PunchStyle,
  type ScreenLayout,
} from "@/lib/editor/arrange";
import {
  CUT_KINDS,
  cutRanges,
  freezeFrame,
  inSeconds,
  insertTime,
  makeCut,
  need,
  rippleTrim,
  rollCut,
  setClipSpeed,
  slideClip,
  slipClip,
  type CutKind,
  type CutMethod,
  type FrameRange,
} from "@/lib/editor/cuts";
import {
  DIRECTIONS,
  EASINGS,
  timelineDurationInFrames,
  TRANSITION_TYPES,
  type Direction,
  type EasingId,
  type Finish,
  type Keyframe,
  type Timeline,
} from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import type { CUTTING_EDITS } from "@/lib/tools/defs/edit-cutting";
import { FPS } from "@/lib/video/schema";
import { bool, EditInputError, ids, num, oneOf, required, rows, str, type EditPlan, type Row } from "./edit-input";

const frames = (seconds: number) => Math.round(seconds * FPS);
const maybe = (value: unknown) => {
  const given = num(value);
  return given === undefined ? undefined : frames(given);
};
/** A named moment of each entry, in frames. Every entry has to have it. */
const moment = (row: Row, field = "atSec") => {
  const given = maybe(row[field]);
  if (given === undefined) throw new EditInputError(`Each entry needs ${field}, in seconds.`);
  return given;
};
const clip = (row: Row) => required(str(row.itemId), "Pass the clip id.");
const spans = (value: unknown): FrameRange[] =>
  rows(value).map((row) => {
    const span = { from: moment(row, "startSec"), to: moment(row, "endSec") };
    if (span.to <= span.from) throw new EditInputError("Each stretch has to end after it starts.");
    return span;
  });

const cutName = (kind: CutKind) => (kind === "straight" ? "a straight cut" : kind === "j" ? "a J-cut" : kind === "l" ? "an L-cut" : `a ${TRANSITIONS[kind].name.toLowerCase()} transition`);

/** The beats to cut on: from a tempo, or else the beat markers that are already there. */
const beatsOf = (timeline: Timeline, row: Row): number[] => {
  const bpm = num(row.bpm);
  const every = num(row.every) ?? 1;
  if (bpm) return beatGrid(bpm, maybe(row.firstBeatSec) ?? 0, timelineDurationInFrames(timeline) + 10 * FPS, every);
  const marked = (timeline.markers ?? []).filter((marker) => /^beat\b/i.test(marker.label)).map((marker) => marker.at);
  return marked.filter((_, index) => index % every === 0);
};

/** Turns the cutting-room tools' arguments into timeline edits. Seconds come in, frames go on. */
export const CUTTING_BUILDERS: Record<(typeof CUTTING_EDITS)[number], (row: Row) => EditPlan> = {
  edit_make_cut: (row) => {
    const firstId = required(str(row.firstId), "Pass both clip ids.");
    const secondId = required(str(row.secondId), "Pass both clip ids.");
    const kind = oneOf<CutKind>([...CUT_KINDS, ...TRANSITION_TYPES], row.kind);
    if (!kind) throw new EditInputError("Pass kind: straight, j, l, or a transition.");
    return {
      summary: `Made ${cutName(kind)}.`,
      edit: (timeline) =>
        makeCut(timeline, {
          firstId,
          secondId,
          kind,
          frames: maybe(row.seconds),
          method: oneOf<CutMethod>(["auto", "handles", "overlap"], row.method),
          direction: oneOf<Direction>(DIRECTIONS, row.direction),
        }),
    };
  },
  edit_adjust_cut: (row) => {
    const itemId = clip(row);
    const trim = oneOf(["ripple", "roll", "slip", "slide"] as const, row.trim);
    const by = maybe(row.bySec);
    if (!trim) throw new EditInputError("Pass trim: ripple, roll, slip, or slide.");
    if (!by) throw new EditInputError("Pass bySec, at least one frame (0.034) either way.");
    const edge = oneOf(["start", "end"] as const, row.edge) ?? "end";
    return {
      summary: { ripple: "Trimmed the clip and closed up.", roll: "Moved the cut.", slip: "Slipped the clip to another moment.", slide: "Slid the clip along." }[trim],
      edit: (timeline) => {
        if (trim === "ripple") return rippleTrim(timeline, itemId, edge, by);
        if (trim === "slip") return slipClip(timeline, itemId, by);
        if (trim === "slide") return slideClip(timeline, itemId, by);
        const { item, track } = need(timeline, itemId);
        const nextId = str(row.nextId) || [...track.items].filter((other) => other.from > item.from).sort((a, b) => a.from - b.from)[0]?.id;
        if (!nextId) throw new Error("There is no clip after that one, so there is no cut to roll.");
        return rollCut(timeline, itemId, nextId, by);
      },
    };
  },
  edit_cut_range: (row) => {
    const ranges = spans(row.ranges);
    if (ranges.length === 0) throw new EditInputError("Pass at least one stretch of time.");
    const taken = inSeconds(ranges.reduce((sum, range) => sum + range.to - range.from, 0));
    return {
      summary: `Cut ${taken} s out.`,
      edit: (timeline) => cutRanges(timeline, ranges, { close: bool(row.close) ?? true, cutMusic: row.cutMusic === true, trackIds: ids(row.trackIds) }),
    };
  },
  edit_insert_gap: (row) => {
    const at = moment(row);
    const length = maybe(row.seconds);
    if (!length) throw new EditInputError("Pass how many seconds to open up.");
    return { summary: `Opened up ${inSeconds(length)} s.`, edit: (timeline) => ({ timeline: insertTime(timeline, at, length), changedItemIds: [] }) };
  },
  edit_reorder_shots: (row) => {
    const order = ids(row.itemIds) ?? [];
    if (order.length === 0) throw new EditInputError("Pass the shots' clip ids in the order you want.");
    return { summary: "Put the shots in a new order.", edit: (timeline) => reorderShots(timeline, order) };
  },
  edit_set_speed: (row) => {
    const itemId = clip(row);
    const points = rows(row.points).map((point) => {
      const speed = num(point.speed);
      if (!speed) throw new EditInputError("Each point needs a speed.");
      return { at: moment(point), speed };
    });
    if (points.length === 1) throw new EditInputError("Pass two points or more.");
    return {
      summary: "Changed the clip's speed.",
      edit: (timeline) =>
        setClipSpeed(timeline, itemId, {
          speed: num(row.speed),
          speedTo: num(row.speedTo),
          reverse: bool(row.reverse),
          fitTo: maybe(row.fitSec),
          ...(points.length ? { points } : {}),
        }),
    };
  },
  edit_freeze_frame: (row) => {
    const itemId = clip(row);
    return { summary: "Froze a frame.", edit: (timeline) => freezeFrame(timeline, itemId, maybe(row.atSec), maybe(row.seconds) ?? 45) };
  },
  edit_keyframes: (row) => {
    const itemId = clip(row);
    if (!Array.isArray(row.keyframes)) throw new EditInputError("Pass keyframes. An empty list removes the animation.");
    const keyframes = rows(row.keyframes).map((point): Keyframe => {
      const values = { x: num(point.x), y: num(point.y), scale: num(point.scale), rotation: num(point.rotation), opacity: num(point.opacity) };
      if (Object.values(values).every((value) => value === undefined)) throw new EditInputError("Each keyframe needs at least one of x, y, scale, rotation, opacity.");
      return { at: moment(point), ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)), ease: oneOf<EasingId>(EASINGS, point.ease) };
    });
    return {
      summary: keyframes.length ? "Animated the clip." : "Removed the clip's animation.",
      edit: (timeline) => setKeyframes(timeline, itemId, keyframes, { add: row.add === true }),
    };
  },
  edit_punch_in: (row) => {
    const itemId = clip(row);
    return {
      summary: "Punched in on the shot.",
      edit: (timeline) =>
        punchIn(timeline, itemId, {
          scale: num(row.scale) ?? 1.25,
          from: maybe(row.startSec),
          to: maybe(row.endSec),
          x: num(row.x),
          y: num(row.y),
          style: oneOf<PunchStyle>(["cut", "smooth", "snap"], row.style) ?? "cut",
        }),
    };
  },
  edit_split_screen: (row) => {
    const itemIds = ids(row.itemIds) ?? [];
    const layout = oneOf<ScreenLayout>(SCREEN_LAYOUTS, row.layout);
    if (!layout) throw new EditInputError(`Pass layout: ${SCREEN_LAYOUTS.join(", ")}.`);
    return {
      summary: `Put the clips together on screen: ${layout}.`,
      edit: (timeline) => splitScreen(timeline, { itemIds, layout, gap: num(row.gap), radius: num(row.radius), size: num(row.insetSize) }),
    };
  },
  edit_set_region: (row) => {
    const itemId = clip(row);
    const box = { x: num(row.x), y: num(row.y), w: num(row.width), h: num(row.height) };
    const radius = num(row.radius);
    if (row.reset === true) return { summary: "The clip fills the frame again.", edit: (timeline) => setRegion(timeline, itemId, null) };
    if (Object.values(box).every((value) => value === undefined) && radius === undefined) throw new EditInputError("Pass x, y, width and height, a radius, or reset.");
    return {
      summary: "Put the clip in a box.",
      edit: (timeline) => {
        const { item } = need(timeline, itemId);
        const now = (item.kind === "video" || item.kind === "image" ? item.region : undefined) ?? { x: 0, y: 0, w: 100, h: 100 };
        const region = { x: box.x ?? now.x, y: box.y ?? now.y, w: box.w ?? now.w, h: box.h ?? now.h };
        if (region.x + region.w > 100.01 || region.y + region.h > 100.01) throw new Error("That box goes past the edge of the frame. x + width and y + height can be 100 at most.");
        return setRegion(timeline, itemId, region, radius);
      },
    };
  },
  edit_set_levels: (row) => {
    const itemId = clip(row);
    if (!Array.isArray(row.points)) throw new EditInputError("Pass points. An empty list removes the volume line.");
    const points = rows(row.points).map((point) => {
      const db = num(point.db);
      if (db === undefined) throw new EditInputError("Each point needs db.");
      return { at: moment(point), gain: db <= -60 ? 0 : Math.round(10 ** (Math.min(12, db) / 20) * 1000) / 1000 };
    });
    return { summary: points.length ? "Drew the clip's volume line." : "Removed the clip's volume line.", edit: (timeline) => setLevels(timeline, itemId, points) };
  },
  edit_duck: (row) => {
    const ranges = spans(row.ranges);
    const byDb = num(row.byDb) ?? 12;
    return {
      summary: "Ducked the music under the speech.",
      edit: (timeline) =>
        duckMusic(timeline, {
          itemIds: ids(row.itemIds),
          byDb,
          attack: maybe(row.attackSec) ?? 8,
          release: maybe(row.releaseSec) ?? 18,
          ...(ranges.length ? { ranges } : {}),
        }),
    };
  },
  edit_set_markers: (row) => {
    const added = rows(row.add).map((marker) => ({ at: moment(marker), label: required(str(marker.label), "Each marker needs a label.") }));
    const bpm = num(row.bpm);
    const clear = oneOf(["all", "beats"] as const, row.clear);
    if (added.length === 0 && !bpm && !clear) throw new EditInputError("Pass markers to add, a bpm, or what to clear.");
    return {
      summary: added.length || bpm ? "Set markers." : "Cleared markers.",
      edit: (timeline) => {
        const beats = bpm ? beatGrid(bpm, maybe(row.firstBeatSec) ?? 0, timelineDurationInFrames(timeline), num(row.every) ?? 1) : [];
        // A new grid replaces the old one: two grids at once can't be cut to.
        return setMarkers(timeline, { add: [...added, ...beats.map((at, index) => ({ at, label: `Beat ${index + 1}` }))], clear: clear ?? (bpm ? "beats" : undefined) });
      },
    };
  },
  edit_fit_to_beats: (row) => ({
    summary: "Moved the cuts onto the beat.",
    edit: (timeline) => fitToBeats(timeline, beatsOf(timeline, row), maybe(row.shortestSec) ?? 12),
  }),
  edit_set_finish: (row) => {
    const change: { [Key in keyof Finish]?: Finish[Key] | null } = {};
    if (row.letterbox === "none") change.letterbox = null;
    else if (typeof row.letterbox === "string" && row.letterbox in LETTERBOXES) change.letterbox = Math.round(LETTERBOXES[row.letterbox as LetterboxName] * 1000) / 1000;
    if (num(row.grain) !== undefined) change.grain = num(row.grain);
    const background = str(row.background);
    if (background) change.background = background === "none" ? null : background;
    if (row.loudness === "none") change.loudness = null;
    else if (num(row.loudness) !== undefined) change.loudness = num(row.loudness);
    if (Object.keys(change).length === 0) throw new EditInputError("Pass letterbox, grain, background, or loudness.");
    return { summary: "Changed the finish of the whole video.", edit: (timeline) => setFinish(timeline, change) };
  },
};
