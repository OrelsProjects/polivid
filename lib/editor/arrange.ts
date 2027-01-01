/** Moves inside a clip, several pictures at once, sound levels, beats, and the finish of the whole video. Times are frames. */
import { sortKeyframes } from "./animate";
import { endOf, freeLayer, inSeconds, isMusic, need, rippleFrom, rippleTrim, soundsOf, type CutResult, type FrameRange } from "./cuts";
import { coverFrame } from "./framing";
import { mainTrack } from "./append-shot";
import { addItem, deleteItem, replaceItem, spareFrames, toLength } from "./operations";
import {
  findItem,
  MAX_KEYFRAMES,
  MAX_LEVELS,
  MAX_MARKERS,
  newId,
  timelineDurationInFrames,
  type AudioItem,
  type Finish,
  type ImageItem,
  type Keyframe,
  type Level,
  type Marker,
  type Region,
  type TextItem,
  type Timeline,
  type TimelineItem,
  type VideoItem,
} from "./schema";

// ---------- Moves ----------

type Animated = VideoItem | ImageItem | TextItem;

const needAnimated = (timeline: Timeline, itemId: string): Animated => {
  const { item } = need(timeline, itemId);
  if (item.kind !== "video" && item.kind !== "image" && item.kind !== "text") throw new Error("Only video, picture and text clips can move.");
  return item;
};

/** Keyframes at these frames of the timeline. They replace the clip's own, or join them with `add`. An empty list removes them. */
export const setKeyframes = (timeline: Timeline, itemId: string, points: readonly Keyframe[], options: { add?: boolean } = {}): CutResult => {
  const item = needAnimated(timeline, itemId);
  if (points.length === 0) return { timeline: replaceItem(timeline, itemId, { ...item, keyframes: undefined }), changedItemIds: [itemId] };
  const local = points.map((point) => ({ ...point, at: point.at - item.from }));
  if (local.some((point) => point.at < 0 || point.at > item.durationInFrames)) {
    throw new Error(`Every keyframe has to be inside the clip, from ${inSeconds(item.from)} to ${inSeconds(endOf(item))} s.`);
  }
  const taken = new Set(local.map((point) => point.at));
  const kept = options.add ? (item.keyframes ?? []).filter((point) => !taken.has(point.at)) : [];
  const keyframes = sortKeyframes([...kept, ...local]);
  if (keyframes.length > MAX_KEYFRAMES) throw new Error(`A clip can have ${MAX_KEYFRAMES} keyframes at most.`);
  const small = item.kind === "video" && keyframes.some((point) => (point.scale ?? 1) < 1);
  return {
    timeline: replaceItem(timeline, itemId, { ...item, keyframes }),
    changedItemIds: [itemId],
    note: small ? "Video always fills its box, so it can't be drawn smaller than 1. For a smaller picture use edit_split_screen or edit_set_region." : undefined,
  };
};

export type PunchStyle = "cut" | "smooth" | "snap";

/** Goes closer on part of the picture, from one moment to another: at once, slowly, or with a quick snap. */
export const punchIn = (
  timeline: Timeline,
  itemId: string,
  input: { scale: number; from?: number; to?: number; x?: number; y?: number; style: PunchStyle },
): CutResult => {
  const item = needAnimated(timeline, itemId);
  if (item.kind === "text") throw new Error("Only video and picture clips can be punched in on. Use edit_keyframes for text.");
  const start = Math.max(0, (input.from ?? item.from) - item.from);
  const end = Math.min(item.durationInFrames, (input.to ?? endOf(item)) - item.from);
  if (end - start < 2) throw new Error("The end has to come after the start, inside the clip.");
  const base = item.kind === "video" ? coverFrame(item.transform) : item.transform;
  const scale = base.scale * input.scale;
  // Brings the chosen point toward the middle, as far as the picture's edge allows.
  const reach = Math.max(0, ((scale - 1) / 2) * 100);
  const toward = (point: number | undefined, own: number) =>
    Math.round(Math.min(reach, Math.max(-reach, point === undefined ? own * input.scale : (50 - point) * scale)) * 100) / 100;
  const near = { scale: Math.round(scale * 1000) / 1000, x: toward(input.x, base.x), y: toward(input.y, base.y) };
  const far = { scale: base.scale, x: base.x, y: base.y };
  const points: Keyframe[] = [];
  if (input.style === "smooth") points.push({ at: start, ...far, ease: "hold" }, { at: end, ...near, ease: "ease-in-out" });
  else if (input.style === "snap") points.push({ at: start, ...far, ease: "hold" }, { at: Math.min(end - 1, start + 6), ...near, ease: "snap" });
  else points.push({ at: start, ...near, ease: "hold" });
  if (end < item.durationInFrames) points.push({ at: input.style === "smooth" ? end + 1 : end, ...far, ease: "hold" });
  return setKeyframes(
    timeline,
    itemId,
    points.filter((point) => point.at <= item.durationInFrames).map((point) => ({ ...point, at: point.at + item.from })),
    { add: true },
  );
};

// ---------- Several pictures at once ----------

export const SCREEN_LAYOUTS = [
  "side-by-side",
  "stacked",
  "three-columns",
  "three-rows",
  "grid",
  "big-left",
  "big-right",
  "big-top",
  "inset-top-left",
  "inset-top-right",
  "inset-bottom-left",
  "inset-bottom-right",
] as const;
export type ScreenLayout = (typeof SCREEN_LAYOUTS)[number];

const box = (x: number, y: number, w: number, h: number): Region => ({ x, y, w, h });

const cellsOf = (layout: ScreenLayout, size: number): (Region | null)[] => {
  const third = 100 / 3;
  const near = 4;
  const far = 96 - size;
  switch (layout) {
    case "side-by-side":
      return [box(0, 0, 50, 100), box(50, 0, 50, 100)];
    case "stacked":
      return [box(0, 0, 100, 50), box(0, 50, 100, 50)];
    case "three-columns":
      return [0, 1, 2].map((index) => box(index * third, 0, third, 100));
    case "three-rows":
      return [0, 1, 2].map((index) => box(0, index * third, 100, third));
    case "grid":
      return [box(0, 0, 50, 50), box(50, 0, 50, 50), box(0, 50, 50, 50), box(50, 50, 50, 50)];
    case "big-left":
      return [box(0, 0, 66.67, 100), box(66.67, 0, 33.33, 50), box(66.67, 50, 33.33, 50)];
    case "big-right":
      return [box(33.33, 0, 66.67, 100), box(0, 0, 33.33, 50), box(0, 50, 33.33, 50)];
    case "big-top":
      return [box(0, 0, 100, 66.67), box(0, 66.67, 50, 33.33), box(50, 66.67, 50, 33.33)];
    // The first clip stays full and the second sits over it.
    case "inset-top-left":
      return [null, box(near, near, size, size)];
    case "inset-top-right":
      return [null, box(far, near, size, size)];
    case "inset-bottom-left":
      return [null, box(near, far, size, size)];
    case "inset-bottom-right":
      return [null, box(far, far, size, size)];
  }
};

/** Half the gap comes off every side that faces another picture. The frame's own edges stay full. */
const withGap = (cell: Region, gap: number): Region => {
  const half = gap / 2;
  const left = cell.x > 0.1 ? half : 0;
  const top = cell.y > 0.1 ? half : 0;
  const right = cell.x + cell.w < 99.9 ? half : 0;
  const bottom = cell.y + cell.h < 99.9 ? half : 0;
  const round = (value: number) => Math.round(value * 100) / 100;
  return { x: round(cell.x + left), y: round(cell.y + top), w: round(cell.w - left - right), h: round(cell.h - top - bottom) };
};

/** Shows several clips together. They all start with the first one, each on a layer of its own. */
export const splitScreen = (
  timeline: Timeline,
  input: { itemIds: readonly string[]; layout: ScreenLayout; gap?: number; radius?: number; size?: number },
): CutResult => {
  const inset = input.layout.startsWith("inset");
  const cells = cellsOf(input.layout, input.size ?? 32);
  const ids = [...new Set(input.itemIds)];
  if (ids.length < 2 || ids.length > cells.length) {
    throw new Error(`${input.layout} takes ${cells.length === 2 ? "2 clips" : `2 to ${cells.length} clips`}. Pass their ids in the order they fill it.`);
  }
  for (const id of ids) {
    const { item } = need(timeline, id);
    if (item.kind !== "video" && item.kind !== "image") throw new Error("Only video and picture clips can share the screen.");
  }
  const main = need(timeline, ids[0]!);
  const notes: string[] = [];
  let next = timeline;
  for (const id of ids.slice(1)) {
    const { item, track } = need(next, id);
    const sounds = soundsOf(next, item);
    const start = findItem(next, ids[0]!)!.item.from;
    const sharesTrack = track.id === main.track.id;
    for (const entry of [item, ...sounds]) next = deleteItem(next, entry.id);
    // Only a clip that stood in the row of shots leaves a hole worth closing.
    if (sharesTrack) next = rippleFrom(next, endOf(item), -item.durationInFrames);
    const from = findItem(next, ids[0]!)!.item.from;
    const layer = freeLayer(next, from, from + item.durationInFrames);
    next = addItem(layer.timeline, { ...item, from, transitionIn: null, transitionOut: null }, layer.trackId);
    for (const sound of sounds) next = addItem(next, { ...sound, from: Math.max(0, sound.from - item.from + start) });
  }
  const shown = ids.map((id) => findItem(next, id)!.item as VideoItem | ImageItem);
  const shortest = Math.min(...shown.map((item) => item.durationInFrames));
  for (const [index, item] of shown.entries()) {
    const cell = cells[index]!;
    const region = cell ? (inset ? cell : withGap(cell, input.gap ?? 0)) : undefined;
    const radius = input.radius !== undefined && cell ? input.radius : item.radius;
    next = replaceItem(next, item.id, { ...item, region, ...(radius ? { radius } : {}) });
  }
  // With no full picture behind them, a clip that ended early would leave an empty box.
  if (!inset && shown.some((item) => item.durationInFrames > shortest)) {
    for (const item of shown.slice(1)) {
      if (item.durationInFrames > shortest) next = replaceItem(next, item.id, toLength(findItem(next, item.id)!.item, shortest));
    }
    if (shown[0]!.durationInFrames > shortest) next = rippleTrim(next, ids[0]!, "end", shortest - shown[0]!.durationInFrames).timeline;
    notes.push(`They all run ${inSeconds(shortest)} s, as long as the shortest.`);
  }
  if (shown.filter((item) => item.kind === "video" && item.volume > 0).length > 1) notes.push("More than one of them has sound. Lower or mute the ones that shouldn't be heard.");
  return { timeline: next, changedItemIds: ids, note: notes.join(" ") || undefined };
};

/** Puts one clip in a box of the frame, or back to the whole frame with null. */
export const setRegion = (timeline: Timeline, itemId: string, region: Region | null, radius?: number): CutResult => {
  const { item } = need(timeline, itemId);
  if (item.kind !== "video" && item.kind !== "image") throw new Error("Only video and picture clips can be put in a box.");
  const next = { ...item, region: region ?? undefined, ...(radius === undefined ? (region ? {} : { radius: undefined }) : { radius: radius || undefined }) };
  return { timeline: replaceItem(timeline, itemId, next), changedItemIds: [itemId] };
};

// ---------- Sound levels ----------

const needSound = (timeline: Timeline, itemId: string): VideoItem | AudioItem => {
  const { item } = need(timeline, itemId);
  if (item.kind !== "video" && item.kind !== "audio") throw new Error("Only audio and video clips have sound.");
  return item;
};

/** A volume line through these frames of the timeline. An empty list removes it. */
export const setLevels = (timeline: Timeline, itemId: string, points: readonly Level[]): CutResult => {
  const item = needSound(timeline, itemId);
  if (points.length === 0) return { timeline: replaceItem(timeline, itemId, { ...item, levels: undefined }), changedItemIds: [itemId] };
  if (points.length > MAX_LEVELS) throw new Error(`A clip can have ${MAX_LEVELS} volume points at most.`);
  const levels = points.map((point) => ({ ...point, at: point.at - item.from })).sort((a, b) => a.at - b.at);
  if (levels[0]!.at < 0 || levels.at(-1)!.at > item.durationInFrames) {
    throw new Error(`Every point has to be inside the clip, from ${inSeconds(item.from)} to ${inSeconds(endOf(item))} s.`);
  }
  return { timeline: replaceItem(timeline, itemId, { ...item, levels }), changedItemIds: [itemId] };
};

/** When someone is talking: under the captions when there are any, or else under every clip with a voice of its own. */
export const speechRanges = (timeline: Timeline): { ranges: FrameRange[]; from: "captions" | "clips" } => {
  const items = timeline.tracks.filter((track) => !track.hidden).flatMap((track) => track.items.map((item) => ({ item, muted: track.muted })));
  const range = ({ item }: { item: TimelineItem }) => ({ from: item.from, to: endOf(item) });
  const captions = items.filter(({ item }) => item.kind === "text" && item.role === "caption");
  if (captions.length) return { ranges: captions.map(range), from: "captions" };
  return {
    ranges: items
      .filter(({ item, muted }) => !muted && ((item.kind === "video" && item.volume > 0) || (item.kind === "audio" && item.role !== "music" && item.role !== "sfx" && item.volume > 0)))
      .map(range),
    from: "clips",
  };
};

/** Pauses in speech shorter than this keep the music down, or it would pump up and down. */
const SHORTEST_RISE = 24;

/** Brings the music down while someone talks, and back up after. */
export const duckMusic = (
  timeline: Timeline,
  input: { itemIds?: readonly string[]; byDb: number; attack: number; release: number; ranges?: readonly FrameRange[] },
): CutResult => {
  const music = input.itemIds ? input.itemIds.map((id) => needSound(timeline, id)) : timeline.tracks.filter((track) => !track.locked).flatMap((track) => track.items.filter(isMusic));
  if (music.length === 0) throw new Error("There is no music on this timeline. Add it with edit_add_music, or pass the clip ids to bring down.");
  const speech = input.ranges ? { ranges: [...input.ranges], from: "ranges" } : speechRanges(timeline);
  const talk: FrameRange[] = [];
  for (const range of [...speech.ranges].sort((a, b) => a.from - b.from)) {
    const last = talk.at(-1);
    if (last && range.from - last.to < SHORTEST_RISE + input.attack + input.release) last.to = Math.max(last.to, range.to);
    else talk.push({ ...range });
  }
  if (talk.length === 0) throw new Error("There is no speech to make room for. Pass ranges to say when the music should drop.");
  const gain = Math.round(10 ** (-Math.abs(input.byDb) / 20) * 1000) / 1000;
  let next = timeline;
  for (const item of music) {
    const levels: Level[] = [];
    for (const range of talk) {
      const from = range.from - item.from;
      const to = range.to - item.from;
      if (to <= 0 || from >= item.durationInFrames) continue;
      if (from - input.attack > 0) levels.push({ at: from - input.attack, gain: 1 });
      levels.push({ at: Math.max(0, from), gain }, { at: Math.min(item.durationInFrames, to), gain });
      if (to + input.release < item.durationInFrames) levels.push({ at: to + input.release, gain: 1 });
    }
    next = replaceItem(next, item.id, { ...item, levels: levels.length ? levels.slice(0, MAX_LEVELS) : undefined });
  }
  return {
    timeline: next,
    changedItemIds: music.map((item) => item.id),
    note: `The music drops ${Math.abs(input.byDb)} dB under ${talk.length} stretch${talk.length === 1 ? "" : "es"} of speech${speech.from === "clips" ? ", taken as every clip that has sound. Add captions first, or pass ranges, to follow the words" : ""}.`,
  };
};

// ---------- Beats and markers ----------

export const beatGrid = (bpm: number, first: number, until: number, every = 1): number[] => {
  const beats: number[] = [];
  const step = ((60 * 30) / bpm) * every;
  for (let index = 0; beats.length < MAX_MARKERS; index += 1) {
    const at = Math.round(first + index * step);
    if (at > until) break;
    beats.push(at);
  }
  return beats;
};

export const setMarkers = (timeline: Timeline, input: { add?: readonly Omit<Marker, "id">[]; clear?: "all" | "beats" }): CutResult => {
  const kept = input.clear === "all" ? [] : (timeline.markers ?? []).filter((marker) => input.clear !== "beats" || !/^beat\b/i.test(marker.label));
  const markers = [...kept, ...(input.add ?? []).map((marker) => ({ ...marker, id: newId() }))].sort((a, b) => a.at - b.at);
  if (markers.length > MAX_MARKERS) throw new Error(`A timeline can have ${MAX_MARKERS} markers at most.`);
  return { timeline: { ...timeline, markers: markers.length ? markers : undefined }, changedItemIds: [] };
};

/** Trims the shots of the main track so that every cut lands on a beat, or on every second or fourth one. */
export const fitToBeats = (timeline: Timeline, beats: readonly number[], shortest: number): CutResult => {
  const track = mainTrack(timeline);
  if (!track || track.items.length < 2) throw new Error("There are no cuts to move. The main track needs at least two clips.");
  if (beats.length < 2) throw new Error("There are no beats to cut on. Pass bpm and firstBeatSec, or add beat markers with edit_set_markers.");
  const ids = [...track.items].sort((a, b) => a.from - b.from).map((item) => item.id);
  let next = timeline;
  let missed = 0;
  let moved = 0;
  for (const [index, id] of ids.slice(0, -1).entries()) {
    const item = findItem(next, id)!.item;
    // Where two clips overlap in a transition, its middle is what the eye takes for the cut.
    const overlap = Math.max(0, endOf(item) - findItem(next, ids[index + 1]!)!.item.from);
    const cut = endOf(item) - Math.round(overlap / 2);
    const spare = spareFrames(next, item).end;
    const latest = spare === null ? Infinity : cut + spare;
    const choices = beats.filter((beat) => beat >= item.from + Math.max(shortest, overlap + 1) && beat <= latest);
    if (choices.length === 0) {
      missed += 1;
      continue;
    }
    const target = choices.reduce((best, beat) => (Math.abs(beat - cut) < Math.abs(best - cut) ? beat : best));
    if (target === cut) continue;
    next = rippleTrim(next, id, "end", target - cut).timeline;
    moved += 1;
  }
  return {
    timeline: next,
    changedItemIds: ids,
    note: `${moved} cut${moved === 1 ? "" : "s"} moved onto the beat.${missed ? ` ${missed} clip${missed === 1 ? " is" : "s are"} too short to reach the next one and stayed as ${missed === 1 ? "it was" : "they were"}.` : ""} The video is now ${inSeconds(timelineDurationInFrames(next))} s long.`,
  };
};

// ---------- Order ----------

/**
 * Puts the shots of the main track in this order, back to back. What belongs to a shot goes with it: its
 * separated sound, and the captions, titles and layers that start while it plays. Music stays.
 */
export const reorderShots = (timeline: Timeline, order: readonly string[]): CutResult => {
  const track = mainTrack(timeline);
  if (!track) throw new Error("This timeline has no main track.");
  need(timeline, track.items[0]?.id ?? "");
  const shots = [...track.items].sort((a, b) => a.from - b.from);
  const wanted = [...new Set(order)];
  const unknown = wanted.find((id) => !shots.some((shot) => shot.id === id));
  if (unknown) throw new Error(`${unknown} is not a shot of the main track. Pass ids from its row, in the order you want.`);
  const ids = [...wanted, ...shots.map((shot) => shot.id).filter((id) => !wanted.includes(id))];
  const starts = new Map<string, number>();
  let at = shots[0]!.from;
  for (const id of ids) {
    starts.set(id, at);
    at += shots.find((shot) => shot.id === id)!.durationInFrames;
  }
  const shotAt = (frame: number) => [...shots].reverse().find((shot) => shot.from <= frame) ?? shots[0]!;
  const soundOwner = new Map(shots.flatMap((shot) => soundsOf(timeline, shot).map((sound) => [sound.id, shot] as const)));
  const shiftOf = (item: TimelineItem) => {
    const shot = soundOwner.get(item.id) ?? shotAt(item.from);
    return starts.get(shot.id)! - shot.from;
  };
  const next: Timeline = {
    ...timeline,
    tracks: timeline.tracks.map((entry) => {
      if (entry.locked) return entry;
      const items = entry.items.map((item) => {
        // A transition belongs to a pair of shots, and the pairs are new.
        const plain = entry.id === track.id ? { ...item, transitionIn: null, transitionOut: null } : item;
        return isMusic(item) ? item : { ...plain, from: Math.max(0, item.from + shiftOf(item)) };
      });
      return { ...entry, items: items.sort((a, b) => a.from - b.from) };
    }),
  };
  const hadTransitions = shots.some((shot) => shot.transitionIn ?? shot.transitionOut);
  return {
    timeline: next,
    changedItemIds: ids,
    note: `The shots now stand back to back in that order.${hadTransitions ? " Their transitions were removed: add the ones you want with edit_make_cut." : ""}`,
  };
};

// ---------- The whole video ----------

/** Names people use for picture shapes, as width over height. */
export const LETTERBOXES = { "2.39": 2.39, "2.35": 2.35, "2.20": 2.2, "2.00": 2, "1.85": 1.85, "1.66": 1.66, "4:3": 4 / 3, "1:1": 1, "4:5": 0.8 } as const;
export type LetterboxName = keyof typeof LETTERBOXES;

/** Changes what is passed and keeps the rest. Null puts one back to nothing. */
export const setFinish = (timeline: Timeline, change: { [Key in keyof Finish]?: Finish[Key] | null }): CutResult => {
  const finish = Object.fromEntries(Object.entries({ ...timeline.finish, ...change }).filter(([, value]) => value !== null && value !== undefined && value !== 0)) as Finish;
  return { timeline: { ...timeline, finish: Object.keys(finish).length ? finish : undefined }, changedItemIds: [] };
};
