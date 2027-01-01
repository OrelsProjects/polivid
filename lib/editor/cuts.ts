/**
 * The cutting room: every kind of cut between two clips, the four trims, taking time out and putting
 * it in, and changing speed. Times here are frames. Anything that makes the video longer or shorter
 * moves what comes after on every track, so sound, captions and titles stay where they belong.
 */
import { FPS } from "@/lib/video/schema";
import { animatedAt } from "./animate";
import { averageSpeed, clipSpeeds, isRemapped, isSilencedByTiming, sourceFrameAt, sourceSpan } from "./clip-time";
import {
  addTrack,
  assertUnlocked,
  fromLaterStart,
  halves,
  reorderTracks,
  replaceItem,
  replaceTrack,
  separateSound,
  spareFrames,
  toLength,
} from "./operations";
import {
  findItem,
  hasTrimStart,
  newId,
  timelineDurationInFrames,
  type AudioItem,
  type Direction,
  type Timeline,
  type TimelineItem,
  type Track,
  type Transition,
  type TransitionType,
  type VideoItem,
} from "./schema";
import { TRANSITIONS } from "./transitions";

export interface CutResult {
  timeline: Timeline;
  changedItemIds: string[];
  /** What the editor should know about how it was done. */
  note?: string;
}

export const endOf = (item: TimelineItem) => item.from + item.durationInFrames;
export const inSeconds = (frames: number) => Math.round((frames / FPS) * 100) / 100;

const allItems = (timeline: Timeline) => timeline.tracks.flatMap((track) => track.items);
export const isMusic = (item: TimelineItem): item is AudioItem => item.kind === "audio" && item.role === "music";
const isBeat = (label: string) => /^beat\b/i.test(label);

export const need = (timeline: Timeline, itemId: string) => {
  const found = findItem(timeline, itemId);
  if (!found) throw new Error("That clip is not on the timeline. Read the timeline and use an id from it.");
  assertUnlocked(found.track);
  return found;
};

/** The video clip a separated sound belongs to: the same file, playing the same moment at the same time. */
export const pictureOf = (timeline: Timeline, sound: AudioItem): VideoItem | null => {
  const speed = averageSpeed(sound);
  const offset = sound.from - sound.trimStart / speed;
  let best: VideoItem | null = null;
  let bestOverlap = -FPS * 3;
  for (const item of allItems(timeline)) {
    if (item.kind !== "video" || item.assetId !== sound.assetId || isSilencedByTiming(item) || averageSpeed(item) !== speed) continue;
    if (Math.abs(item.from - item.trimStart / speed - offset) > 1.5) continue;
    const overlap = Math.min(endOf(item), endOf(sound)) - Math.max(item.from, sound.from);
    if (overlap > bestOverlap) {
      best = item;
      bestOverlap = overlap;
    }
  }
  return best;
};

/** The separated sounds that belong to this video clip. */
export const soundsOf = (timeline: Timeline, item: TimelineItem): AudioItem[] =>
  item.kind !== "video"
    ? []
    : allItems(timeline).filter((other): other is AudioItem => other.kind === "audio" && pictureOf(timeline, other)?.id === item.id);

const mapItems = (timeline: Timeline, change: (item: TimelineItem, track: Track) => TimelineItem | TimelineItem[] | null): Timeline => ({
  ...timeline,
  tracks: timeline.tracks.map((track) =>
    track.locked
      ? track
      : {
          ...track,
          items: track.items.flatMap((item) => {
            const next = change(item, track);
            return next === null ? [] : next;
          }),
        },
  ),
});

/**
 * Moves everything that starts at or after `at` by `delta` frames, on every unlocked track. A
 * separated sound goes with its picture, even when it starts before it, and so do its captions.
 */
export const rippleFrom = (timeline: Timeline, at: number, delta: number, earliest = 0): Timeline => {
  if (delta === 0) return timeline;
  const leads = allItems(timeline).flatMap((item) => {
    if (item.kind !== "audio" || item.from >= at) return [];
    const picture = pictureOf(timeline, item);
    return picture && picture.from >= at ? [item] : [];
  });
  const moves = (item: TimelineItem) => {
    if (item.kind === "audio") {
      const picture = pictureOf(timeline, item);
      if (picture) return picture.from >= at;
    }
    if (item.from >= at) return true;
    return item.kind === "text" && item.role === "caption" && leads.some((lead) => item.from >= lead.from);
  };
  const moved = mapItems(timeline, (item) => (moves(item) ? { ...item, from: Math.max(item.from >= at ? earliest : 0, item.from + delta) } : item));
  return {
    ...moved,
    // Beats belong to the music, which plays on.
    ...(timeline.markers
      ? { markers: timeline.markers.map((marker) => (marker.at >= at && !isBeat(marker.label) ? { ...marker, at: Math.max(0, marker.at + delta) } : marker)) }
      : {}),
  };
};

// ---------- Between two clips ----------

export const CUT_KINDS = ["straight", "j", "l"] as const;
export type CutKind = (typeof CUT_KINDS)[number] | TransitionType;
/** `handles` uses more of each file and keeps the length. `overlap` slides the later clip under the earlier one. */
export type CutMethod = "auto" | "handles" | "overlap";

const neighbors = (timeline: Timeline, firstId: string, secondId: string) => {
  const one = need(timeline, firstId);
  const two = need(timeline, secondId);
  if (one.item.id === two.item.id) throw new Error("Pass two different clips.");
  if (one.track.id !== two.track.id) throw new Error("Both clips must be on the same track.");
  const [first, second] = one.item.from <= two.item.from ? [one.item, two.item] : [two.item, one.item];
  const between = one.track.items.some((item) => item.id !== first.id && item.id !== second.id && item.from > first.from && item.from < second.from);
  if (between) throw new Error("There is another clip between those two. Pass two clips that follow each other.");
  return { first, second };
};

const get = <T extends TimelineItem = TimelineItem>(timeline: Timeline, id: string) => findItem(timeline, id)!.item as T;

/** Back to a plain cut: no transition, no gap, and each separated sound ending and starting with its picture. */
const straighten = (timeline: Timeline, firstId: string, secondId: string): Timeline => {
  let next = timeline;
  const first = get(next, firstId);
  const second = get(next, secondId);
  const wasFaded = first.transitionOut || second.transitionIn;
  next = rippleFrom(next, second.from, endOf(first) - second.from);
  next = replaceItem(next, firstId, { ...get(next, firstId), transitionOut: null, ...(wasFaded && first.kind === "video" ? { fadeOut: 0 } : {}) } as TimelineItem);
  next = replaceItem(next, secondId, { ...get(next, secondId), transitionIn: null, ...(wasFaded && second.kind === "video" ? { fadeIn: 0 } : {}) } as TimelineItem);
  const cut = endOf(get(next, firstId));
  for (const sound of soundsOf(next, get(next, firstId))) {
    const room = spareFrames(next, sound).end;
    const length = cut - sound.from;
    if (length > 0) next = replaceItem(next, sound.id, toLength(sound, room === null ? length : Math.min(length, sound.durationInFrames + room)));
  }
  for (const sound of soundsOf(next, get(next, secondId))) {
    const room = spareFrames(next, sound).start;
    const delta = Math.max(room === null ? -Infinity : -room, cut - sound.from);
    if (delta < sound.durationInFrames) next = replaceItem(next, sound.id, fromLaterStart(sound, delta));
  }
  return next;
};

const isAudible = (timeline: Timeline, item: TimelineItem) =>
  item.kind === "video" && item.volume > 0 && !isSilencedByTiming(item) && !findItem(timeline, item.id)!.track.muted;

/** Gives the clip's sound a track of its own, unless it has one already or is silent. */
const freeSound = (timeline: Timeline, itemId: string) =>
  isAudible(timeline, get(timeline, itemId)) ? separateSound(timeline, itemId).timeline : timeline;

/** Whether a clip fills the frame, so whatever is under it can't be seen. */
const fillsFrame = (item: TimelineItem) => {
  if (item.kind === "scene") return true;
  if (item.kind !== "video" && item.kind !== "image") return false;
  return !item.region && !item.radius && !item.blend && item.opacity === 1 && !item.keyframes && item.transform.fit === "cover" && item.transform.scale >= 1 && !item.effects?.key;
};

const room = (spare: number | null) => spare ?? Infinity;

const splitEdit = (timeline: Timeline, firstId: string, secondId: string, kind: "j" | "l", length: number, method: CutMethod): CutResult => {
  const early = kind === "j" ? secondId : firstId;
  if (!isAudible(timeline, get(timeline, early)) && soundsOf(timeline, get(timeline, early)).length === 0) {
    throw new Error(kind === "j" ? "The second clip is silent, so there is nothing to hear early." : "The first clip is silent, so there is nothing to carry over.");
  }
  const first = get(timeline, firstId);
  const second = get(timeline, secondId);
  if (length >= first.durationInFrames - 1 || length >= second.durationInFrames - 1) throw new Error("That is longer than one of the clips. Pass fewer seconds.");
  const spare = kind === "j" ? spareFrames(timeline, first).end : spareFrames(timeline, second).start;
  const canRoll = room(spare) >= length;
  if (method === "handles" && !canRoll) {
    throw new Error(`The ${kind === "j" ? "first clip has only" : "second clip has only"} ${inSeconds(spare ?? 0)} s of unused footage there. Use method overlap.`);
  }
  if (method !== "overlap" && canRoll) {
    // Only the picture's cut moves. Both sounds stay exactly where they are.
    let next = freeSound(freeSound(timeline, firstId), secondId);
    const by = kind === "j" ? length : -length;
    next = replaceItem(next, firstId, toLength(get(next, firstId), first.durationInFrames + by));
    next = replaceItem(next, secondId, fromLaterStart(get(next, secondId), by));
    return {
      timeline: next,
      changedItemIds: [firstId, secondId],
      note: `The picture cut moved ${inSeconds(length)} s ${kind === "j" ? "later" : "earlier"}; the sound and the length are unchanged. ${kind === "j" ? "The first clip now shows" : "The second clip now starts with"} ${inSeconds(length)} s of its file that was cut before, so look at it.`,
    };
  }
  let next = freeSound(timeline, early);
  next = rippleFrom(next, second.from, -length);
  next =
    kind === "j"
      ? replaceItem(next, secondId, fromLaterStart(get(next, secondId), length))
      : replaceItem(next, firstId, toLength(get(next, firstId), first.durationInFrames - length));
  return {
    timeline: next,
    changedItemIds: [firstId, secondId],
    note: `Everything from the second clip on moved ${inSeconds(length)} s earlier, so the two sounds play together for that long and the video is that much shorter. If both clips have speech there, use fewer seconds.`,
  };
};

const withTransition = (
  timeline: Timeline,
  firstId: string,
  secondId: string,
  type: TransitionType,
  wanted: number,
  method: CutMethod,
  direction?: Direction,
): CutResult => {
  const info = TRANSITIONS[type];
  const first = get(timeline, firstId);
  const second = get(timeline, secondId);
  const shortest = Math.min(first.durationInFrames, second.durationInFrames);
  const length = Math.max(2, Math.min(wanted, Math.floor(shortest / 2), 90));
  const made = (frames: number): Transition => ({ type, durationInFrames: Math.max(1, frames), ...(direction && info.direction ? { direction } : {}) });
  const fades = (clip: TimelineItem, out: number | null, into: number | null) =>
    clip.kind === "video" && clip.volume > 0 ? { ...(out === null ? {} : { fadeOut: out }), ...(into === null ? {} : { fadeIn: into }) } : {};

  if (info.joins === "cut") {
    // A flash hits on the cut and dies away after it. The others take half on each side.
    const before = Math.max(1, Math.round(length * (type === "flash" ? 0.25 : 0.5)));
    const after = Math.max(1, length - before);
    const dips = type === "dip-black" || type === "dip-white";
    let next = replaceItem(timeline, firstId, { ...first, transitionOut: made(before), ...(dips ? fades(first, before, null) : {}) } as TimelineItem);
    next = replaceItem(next, secondId, { ...second, transitionIn: made(after), ...(dips ? fades(second, null, after) : {}) } as TimelineItem);
    return { timeline: next, changedItemIds: [firstId, secondId] };
  }

  const after = Math.ceil(length / 2);
  const before = length - after;
  const spares = { first: room(spareFrames(timeline, first).end), second: room(spareFrames(timeline, second).start) };
  const canUseHandles = spares.first >= after && spares.second >= before;
  if (method === "handles" && !canUseHandles) {
    throw new Error("Those clips don't have enough unused footage around the cut. Use method overlap, or a shorter transition.");
  }
  const handles = method !== "overlap" && canUseHandles;
  let next = timeline;
  if (handles) {
    next = replaceItem(next, firstId, toLength(first, first.durationInFrames + after));
    next = replaceItem(next, secondId, fromLaterStart(second, -before));
  } else {
    next = rippleFrom(next, second.from, -length);
  }
  // Under a clip that fills the frame the first one simply stays. Fading both would let the background through.
  const leaves = info.outgoing || (type === "fade" && !(fillsFrame(first) && fillsFrame(second)));
  next = replaceItem(next, firstId, { ...get(next, firstId), transitionOut: leaves ? made(length) : null, ...fades(first, length, null) } as TimelineItem);
  next = replaceItem(next, secondId, { ...get(next, secondId), transitionIn: made(length), ...fades(second, null, length) } as TimelineItem);
  // Later clips are drawn over earlier ones, which the track's order decides.
  const { track } = findItem(next, secondId)!;
  next = replaceTrack(next, track.id, { ...track, items: [...track.items].sort((a, b) => a.from - b.from) });
  return {
    timeline: next,
    changedItemIds: [firstId, secondId],
    note: handles
      ? "It uses footage from both files that was cut before, so the length is unchanged."
      : `The clips overlap for ${inSeconds(length)} s, so everything after moved that much earlier.`,
  };
};

const crossfadeSounds = (timeline: Timeline, first: AudioItem, second: AudioItem, length: number): CutResult => {
  const overlap = Math.max(1, Math.min(length, first.durationInFrames - 1, second.durationInFrames - 1));
  const spare = room(spareFrames(timeline, first).end);
  let next = timeline;
  if (spare >= overlap) next = replaceItem(next, first.id, { ...toLength(first, second.from + overlap - first.from), fadeOut: overlap });
  else {
    next = replaceItem(next, first.id, { ...first, fadeOut: overlap });
    next = replaceItem(next, second.id, { ...second, from: Math.max(0, endOf(first) - overlap) });
  }
  next = replaceItem(next, second.id, { ...get<AudioItem>(next, second.id), fadeIn: overlap });
  return { timeline: next, changedItemIds: [first.id, second.id], note: "One sound fades into the other." };
};

/** Joins two clips that follow each other. Whatever was between them before is undone first. */
export const makeCut = (
  timeline: Timeline,
  input: { firstId: string; secondId: string; kind: CutKind; frames?: number; method?: CutMethod; direction?: Direction },
): CutResult => {
  const { first, second } = neighbors(timeline, input.firstId, input.secondId);
  if (first.kind === "audio" && second.kind === "audio") {
    if (input.kind !== "fade") throw new Error("Two sounds can only be joined with a fade.");
    return crossfadeSounds(timeline, first, second, input.frames ?? 15);
  }
  const plain = straighten(timeline, first.id, second.id);
  if (input.kind === "straight") return { timeline: plain, changedItemIds: [first.id, second.id] };
  const method = input.method ?? "auto";
  if (input.kind === "j" || input.kind === "l") {
    return splitEdit(plain, first.id, second.id, input.kind, Math.max(1, input.frames ?? 15), method);
  }
  const usual = Math.round(TRANSITIONS[input.kind].seconds * FPS);
  return withTransition(plain, first.id, second.id, input.kind, input.frames ?? usual, method, input.direction);
};

/** A dissolve between two clips of a track, overlapping them by this much. */
export const setCrossfade = (timeline: Timeline, firstId: string, secondId: string, frames: number): Timeline =>
  makeCut(timeline, { firstId, secondId, kind: "fade", frames, method: "overlap" }).timeline;

// ---------- Trims ----------

export type TrimKind = "ripple" | "roll" | "slip" | "slide";

const limited = (wanted: number, least: number, most: number) => Math.min(most, Math.max(least, wanted));

const reached = (wanted: number, got: number) =>
  wanted === got ? undefined : `It could only go ${inSeconds(Math.abs(got))} s: there is no more footage, or no more clip, that way.`;

/** Makes a clip longer or shorter at one edge and moves everything after it to match. */
export const rippleTrim = (timeline: Timeline, itemId: string, edge: "start" | "end", by: number): CutResult => {
  const { item, track } = need(timeline, itemId);
  const spare = spareFrames(timeline, item);
  const sounds = soundsOf(timeline, item);
  if (edge === "end") {
    const got = limited(by, 1 - item.durationInFrames, room(spare.end));
    const oldEnd = endOf(item);
    // A clip that comes in over the end of this one moves too, or their transition would be squeezed.
    const over = track.items.filter((other) => other.id !== itemId && other.from > item.from && other.from < oldEnd).map((other) => other.from);
    let next = rippleFrom(timeline, Math.min(oldEnd, ...over), got);
    next = replaceItem(next, itemId, toLength(item, item.durationInFrames + got));
    for (const sound of sounds) {
      if (Math.abs(endOf(sound) - oldEnd) <= 1) next = replaceItem(next, sound.id, toLength(sound, Math.max(1, sound.durationInFrames + got)));
    }
    return { timeline: next, changedItemIds: [itemId], note: reached(by, got) };
  }
  // The clip keeps its place and starts at another moment, so all that comes later moves the other way.
  const got = limited(by, -room(spare.start), item.durationInFrames - 1);
  const trimmed = { ...fromLaterStart(item, got), from: item.from };
  const ids = new Set(sounds.map((sound) => sound.id));
  let next = rippleFrom(timeline, item.from + 1, -got, item.from);
  next = replaceItem(next, itemId, trimmed);
  for (const sound of sounds.filter((entry) => ids.has(entry.id))) {
    const together = Math.abs(sound.from - item.from) <= 1 && got < sound.durationInFrames;
    next = replaceItem(next, sound.id, together ? { ...fromLaterStart(sound, got), from: sound.from } : { ...sound, from: Math.max(0, sound.from - got) });
  }
  return { timeline: next, changedItemIds: [itemId], note: reached(by, got) };
};

/** Moves the cut between two clips. One gets longer, the other shorter, and nothing else moves. */
export const rollCut = (timeline: Timeline, firstId: string, secondId: string, by: number): CutResult => {
  const { first, second } = neighbors(timeline, firstId, secondId);
  const got = limited(
    by,
    Math.max(1 - first.durationInFrames, -room(spareFrames(timeline, second).start)),
    Math.min(second.durationInFrames - 1, room(spareFrames(timeline, first).end)),
  );
  let next = timeline;
  for (const sound of soundsOf(timeline, first)) {
    if (Math.abs(endOf(sound) - endOf(first)) <= 1) next = replaceItem(next, sound.id, toLength(sound, sound.durationInFrames + got));
  }
  for (const sound of soundsOf(timeline, second)) {
    if (Math.abs(sound.from - second.from) <= 1) next = replaceItem(next, sound.id, fromLaterStart(sound, got));
  }
  next = replaceItem(next, first.id, toLength(first, first.durationInFrames + got));
  next = replaceItem(next, second.id, fromLaterStart(second, got));
  return { timeline: next, changedItemIds: [first.id, second.id], note: reached(by, got) };
};

/** Shows another part of the same file in the same place, for the same time. */
export const slipClip = (timeline: Timeline, itemId: string, by: number): CutResult => {
  const { item } = need(timeline, itemId);
  if (!hasTrimStart(item) || (item.kind === "video" && item.freeze)) throw new Error("Only a video or sound clip can be slipped.");
  const spare = spareFrames(timeline, item);
  const got = limited(by, -room(spare.start), room(spare.end));
  const slide = <T extends TimelineItem & { trimStart: number }>(clip: T): T => ({ ...clip, trimStart: Math.max(0, Math.round(clip.trimStart + got * averageSpeed(clip))) });
  let next = replaceItem(timeline, itemId, slide(item));
  for (const sound of soundsOf(timeline, item)) next = replaceItem(next, sound.id, slide(sound));
  return { timeline: next, changedItemIds: [itemId], note: reached(by, got) };
};

/** Moves a clip between its neighbors. They get longer and shorter to make room; the video's length stays. */
export const slideClip = (timeline: Timeline, itemId: string, by: number): CutResult => {
  const { item, track } = need(timeline, itemId);
  const before = track.items.find((other) => other.id !== itemId && Math.abs(endOf(other) - item.from) <= 1);
  const after = track.items.find((other) => other.id !== itemId && Math.abs(other.from - endOf(item)) <= 1);
  if (!before || !after) throw new Error("A clip can only be slid between two clips that touch it. Use edit_move instead.");
  const got = limited(
    by,
    Math.max(1 - before.durationInFrames, -room(spareFrames(timeline, after).start)),
    Math.min(after.durationInFrames - 1, room(spareFrames(timeline, before).end)),
  );
  let next = replaceItem(timeline, before.id, toLength(before, before.durationInFrames + got));
  next = replaceItem(next, after.id, fromLaterStart(after, got));
  next = replaceItem(next, itemId, { ...item, from: item.from + got });
  for (const sound of soundsOf(timeline, item)) next = replaceItem(next, sound.id, { ...sound, from: Math.max(0, sound.from + got) });
  return { timeline: next, changedItemIds: [before.id, itemId, after.id], note: reached(by, got) };
};

// ---------- Time out, time in ----------

export interface FrameRange {
  from: number;
  to: number;
}

const merged = (ranges: readonly FrameRange[]) => {
  const sorted = ranges.filter((range) => range.to > range.from).sort((a, b) => a.from - b.from);
  const joined: FrameRange[] = [];
  for (const range of sorted) {
    const last = joined.at(-1);
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to);
    else joined.push({ ...range });
  }
  return joined;
};

/** A caption cut down to less than this can't be read, so it goes. */
const SHORTEST_TEXT = 6;

/**
 * Takes stretches of time out. `close` moves what follows up, on every track, as when ums and pauses
 * are cut from speech. Without it the time stays, empty. Music plays on through the cuts, and ends
 * with the video, unless `cutMusic` is on.
 */
export const cutRanges = (timeline: Timeline, ranges: readonly FrameRange[], options: { close: boolean; cutMusic?: boolean; trackIds?: readonly string[] }): CutResult => {
  const changed = new Set<string>();
  const total = timelineDurationInFrames(timeline);
  const touches = (track: Track) => !options.trackIds || options.trackIds.includes(track.id);
  let next = timeline;
  const pieces = merged(ranges);
  if (pieces.length === 0) throw new Error("Pass at least one stretch of time, with its end after its start.");
  for (const range of [...pieces].reverse()) {
    const length = range.to - range.from;
    next = mapItems(next, (item, track) => {
      if (!touches(track) || (isMusic(item) && !options.cutMusic)) return item;
      const shift = (entry: TimelineItem) => (options.close && entry.from >= range.to ? { ...entry, from: entry.from - length } : entry);
      if (item.from >= range.to) return shift(item);
      if (endOf(item) <= range.from) return item;
      changed.add(item.id);
      const kept: TimelineItem[] = [];
      let rest: TimelineItem = item;
      if (item.from < range.from) {
        const [left, right] = halves(item, range.from);
        kept.push(left);
        rest = right;
      }
      if (endOf(rest) > range.to) {
        const right = rest.from < range.to ? halves(rest, range.to)[1] : rest;
        // The first piece that is left keeps the clip's id.
        kept.push(shift(kept.length === 0 ? { ...right, id: item.id } : right));
      }
      const readable = kept.filter((piece) => piece.kind !== "text" || piece.durationInFrames >= SHORTEST_TEXT || item.durationInFrames < SHORTEST_TEXT);
      for (const piece of readable) changed.add(piece.id);
      return readable;
    });
    if (options.close && !options.trackIds && next.markers) {
      next = {
        ...next,
        markers: next.markers.flatMap((marker) => {
          if (isBeat(marker.label) || marker.at < range.from) return [marker];
          return marker.at < range.to ? [] : [{ ...marker, at: marker.at - length }];
        }),
      };
    }
  }
  if (options.close && !options.cutMusic && !options.trackIds) {
    const after = Math.max(0, ...allItems(next).filter((item) => !isMusic(item)).map(endOf));
    next = mapItems(next, (item) => (isMusic(item) && endOf(item) <= total && endOf(item) > after && item.from < after ? toLength(item, after - item.from) : item));
  }
  const removed = pieces.reduce((sum, range) => sum + range.to - range.from, 0);
  return {
    timeline: next,
    changedItemIds: [...changed],
    note: options.close ? `${inSeconds(removed)} s came out, and everything after moved up.` : undefined,
  };
};

/** Opens up time at a point. Clips that run across it are split; music plays on and titles stay up. */
export const insertTime = (timeline: Timeline, at: number, length: number): Timeline => {
  const total = timelineDurationInFrames(timeline);
  const leads = new Set(
    allItems(timeline).flatMap((item) => (item.kind === "audio" && item.from < at && (pictureOf(timeline, item)?.from ?? -1) >= at ? [item.id] : [])),
  );
  const opened = mapItems(timeline, (item) => {
    if (leads.has(item.id) || item.from >= at || endOf(item) <= at) {
      return isMusic(item) && item.from < at && endOf(item) >= total - 1 ? toLength(item, item.durationInFrames + Math.min(length, room(spareFrames(timeline, item).end))) : item;
    }
    if (item.kind === "text") return { ...item, durationInFrames: item.durationInFrames + length };
    if (isMusic(item)) {
      const more = endOf(item) >= total - 1 ? Math.min(length, room(spareFrames(timeline, item).end)) : 0;
      return more ? toLength(item, item.durationInFrames + more) : item;
    }
    return halves(item, at);
  });
  return rippleFrom(opened, at, length);
};

// ---------- Speed ----------

const MAX_LENGTH_CHANGE = 60 * 60 * FPS;

/** The clip playing the same part of its file at other speeds, so for another length of time. */
const retimed = (item: VideoItem | AudioItem, speed: number, speedTo: number | undefined, reverse: boolean): VideoItem | AudioItem => {
  const span = sourceSpan(item);
  const length = Math.max(1, Math.round(span / ((speed + (speedTo ?? speed)) / 2)));
  const ratio = length / item.durationInFrames;
  const scaled = <T extends { at: number }>(points: readonly T[] | undefined) => points?.map((point) => ({ ...point, at: Math.round(point.at * ratio) }));
  const next = { ...item, durationInFrames: length };
  if (item.levels) next.levels = scaled(item.levels);
  next.speed = speed === 1 && (speedTo ?? 1) === 1 ? undefined : speed;
  if (next.kind === "video" && item.kind === "video") {
    next.speedTo = speedTo === undefined || speedTo === speed ? undefined : speedTo;
    next.reverse = reverse || undefined;
    if (item.keyframes) next.keyframes = scaled(item.keyframes);
  }
  return next;
};

/** What lies over a clip that has a new length: its captions stretch with it, and the rest moves along. */
const follow = (timeline: Timeline, before: TimelineItem, newLength: number): Timeline => {
  const ratio = newLength / before.durationInFrames;
  const end = endOf(before);
  const stretched = mapItems(timeline, (item) => {
    if (item.kind !== "text" || item.role !== "caption" || item.from < before.from || item.from >= end) return item;
    return {
      ...item,
      from: before.from + Math.round((item.from - before.from) * ratio),
      durationInFrames: Math.max(1, Math.round(item.durationInFrames * ratio)),
      ...(item.words ? { words: item.words.map((word) => ({ ...word, from: Math.round(word.from * ratio), to: Math.round(word.to * ratio) })) } : {}),
    };
  });
  const held = new Set(allItems(stretched).filter((item) => item.kind === "text" && item.role === "caption" && item.from < end + 1).map((item) => item.id));
  const moved = rippleFrom(stretched, end, newLength - before.durationInFrames);
  // A caption that was stretched past the old end has already been placed.
  return mapItems(moved, (item) => {
    const placed = held.has(item.id) ? findItem(stretched, item.id)?.item : null;
    return placed && findItem(timeline, item.id)!.item.from < end ? placed : item;
  });
};

export interface SpeedPoint {
  /** Frame of the timeline, as it is now. */
  at: number;
  speed: number;
}

/** Plays a clip faster, slower, backwards, or with its speed sliding from one value to another. */
export const setClipSpeed = (
  timeline: Timeline,
  itemId: string,
  input: { speed?: number; speedTo?: number; reverse?: boolean; fitTo?: number; points?: readonly SpeedPoint[] },
): CutResult => {
  const { item, track } = need(timeline, itemId);
  if (item.kind !== "video" && item.kind !== "audio") throw new Error("Only video and sound clips have a speed.");
  if (item.kind === "video" && item.freeze) throw new Error("That clip holds a single frame, so it has no speed. Trim it instead.");
  const now = clipSpeeds(item);
  const backwards = item.kind === "video" && item.reverse === true;
  const reverse = input.reverse ?? backwards;
  if (item.kind === "audio" && (input.speedTo !== undefined || input.points || input.reverse)) {
    throw new Error("A sound can be faster or slower, but it can't ramp or play backwards.");
  }

  if (input.points?.length) {
    if (isRemapped(item)) throw new Error("This clip already ramps or runs backwards. Set a plain speed of 1 first.");
    const inside = [...input.points].sort((a, b) => a.at - b.at);
    if (inside.some((point) => point.at < item.from || point.at > endOf(item))) throw new Error("Every point has to be inside the clip.");
    const stops = [{ at: item.from, speed: inside[0]!.speed }, ...inside.filter((point) => point.at > item.from && point.at < endOf(item)), { at: endOf(item), speed: inside.at(-1)!.speed }];
    const pieces: TimelineItem[] = [];
    let rest: TimelineItem = item;
    let at = item.from;
    for (let index = 0; index < stops.length - 1; index += 1) {
      const until = stops[index + 1]!;
      let piece = rest;
      if (until.at < endOf(rest)) [piece, rest] = halves(rest, until.at);
      const played = retimed(piece as VideoItem, stops[index]!.speed, until.speed, false);
      pieces.push({ ...played, id: index === 0 ? item.id : newId(), from: at });
      at += played.durationInFrames;
    }
    const length = at - item.from;
    const stray = soundsOf(timeline, item);
    let next = follow(timeline, item, length);
    const lane = findItem(next, item.id)!.track;
    next = replaceTrack(next, track.id, { ...lane, items: lane.items.flatMap((entry) => (entry.id === item.id ? pieces : [entry])) });
    return {
      timeline: next,
      changedItemIds: pieces.map((piece) => piece.id),
      note: `The clip is now ${pieces.length} pieces that play as one shot, ${inSeconds(length)} s long. Pieces whose speed changes are silent${stray.length ? ", and its separated sound no longer matches: remove it or cover it with music" : ""}.`,
    };
  }

  const speed = input.fitTo ? sourceSpan(item) / input.fitTo : (input.speed ?? (input.speedTo !== undefined || input.reverse !== undefined ? now.start : undefined));
  if (speed === undefined) throw new Error("Pass a speed, points, a length to fit, or reverse.");
  if (speed < 0.1 || speed > 10) throw new Error("A clip can play between 0.1 and 10 times its speed.");
  const ramp = input.fitTo ? undefined : input.speedTo;
  const sounds = soundsOf(timeline, item);
  const next = retimed(item, speed, ramp, reverse);
  const length = next.durationInFrames;
  if (length > MAX_LENGTH_CHANGE) throw new Error("That would make the clip longer than an hour.");
  if (item.kind === "audio") {
    return { timeline: replaceItem(timeline, itemId, next), changedItemIds: [itemId], note: `It is now ${inSeconds(length)} s long. Nothing else moved.` };
  }
  let result = replaceItem(follow(timeline, item, length), itemId, next);
  const silent = isSilencedByTiming(next);
  if (!silent) {
    const ratio = length / item.durationInFrames;
    for (const sound of sounds) {
      result = replaceItem(result, sound.id, { ...retimed(sound, speed, undefined, false), from: Math.max(0, Math.round(item.from + (sound.from - item.from) * ratio)) });
    }
  }
  return {
    timeline: result,
    changedItemIds: [itemId, ...sounds.map((sound) => sound.id)],
    note: [
      `The clip is now ${inSeconds(length)} s long, and everything after it moved to match.`,
      silent ? (sounds.length ? "Its separated sound no longer matches the picture: remove it or cover it." : "It plays without its own sound.") : "",
    ]
      .filter(Boolean)
      .join(" "),
  };
};

/** Stops the picture on one frame for a while, then carries on. At the clip's end it holds the last frame. */
export const freezeFrame = (timeline: Timeline, itemId: string, at: number | undefined, length: number): CutResult => {
  const { item, track } = need(timeline, itemId);
  if (item.kind !== "video") throw new Error("Only a video clip can be frozen. A picture is held by making it longer with edit_trim.");
  const where = at ?? endOf(item);
  if (where < item.from || where > endOf(item)) throw new Error("Pick a moment inside the clip, or leave it out to hold the last frame.");
  const local = Math.min(item.durationInFrames - 1, where - item.from);
  const look = animatedAt(item, local);
  const held: VideoItem = {
    ...structuredClone(item),
    id: newId(),
    from: where,
    durationInFrames: Math.max(1, length),
    trimStart: Math.max(0, Math.round(sourceFrameAt(item, local))),
    freeze: true,
    volume: 0,
    transform: look.transform,
    opacity: look.opacity,
    transitionIn: null,
    transitionOut: null,
  };
  for (const key of ["speed", "speedTo", "reverse", "keyframes", "levels", "fadeIn", "fadeOut"] as const) delete held[key];
  const last = where === endOf(item);
  if (last) held.transitionOut = item.transitionOut;
  const next = insertTime(timeline, where, Math.max(1, length));
  const lane = next.tracks.find((entry) => entry.id === track.id)!;
  const items = last ? lane.items.map((entry) => (entry.id === itemId ? { ...entry, transitionOut: null } : entry)) : lane.items;
  const rest = last ? undefined : items.find((entry) => entry.from === where + held.durationInFrames);
  return {
    timeline: replaceTrack(next, track.id, { ...lane, items: [...items, held].sort((a, b) => a.from - b.from) }),
    // In the order they play: before, the held frame, and the part after it.
    changedItemIds: [itemId, held.id, ...(rest ? [rest.id] : [])],
    note: `The frame holds for ${inSeconds(Math.max(1, length))} s as a clip of its own, and everything after moved by that much.`,
  };
};

/** A visual track with nothing on it for this stretch, above the main one: an existing one, or a new one under the titles. */
export const freeLayer = (timeline: Timeline, from: number, to: number): { timeline: Timeline; trackId: string } => {
  const visual = timeline.tracks.filter((track) => track.kind === "visual");
  const open = visual.slice(1).find((track) => !track.locked && !track.hidden && track.items.every((item) => item.from >= to || endOf(item) <= from));
  // Only the top layer will do: one below another could be covered by it.
  if (open && visual.slice(visual.indexOf(open) + 1).every((track) => track.items.every((item) => item.from >= to || endOf(item) <= from))) {
    return { timeline, trackId: open.id };
  }
  const added = addTrack(timeline, "visual", "Layer");
  const track = added.tracks.at(-1)!;
  return { timeline: reorderTracks(added, track.id, timeline.tracks.findLastIndex((entry) => entry.kind === "visual") + 1), trackId: track.id };
};
