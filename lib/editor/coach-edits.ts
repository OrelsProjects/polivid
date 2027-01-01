import { FPS } from "@/lib/video/schema";
import type { VideoFormat } from "@/lib/video/schema";
import { appendAtMainTrackEnd, mainTrack, placeOverMainTrack } from "./append-shot";
import { clipSpeeds } from "./clip-time";
import { insertTime, makeCut } from "./cuts";
import { cropToRatio, tidyCrop, type CropRatio, type Size } from "./crop";
import { tidyEffects } from "./effects";
import { coverFrame } from "./framing";
import {
  addAsset,
  addItem,
  addTrack,
  createAudioItem,
  createImageItem,
  createTextItem,
  createVideoItem,
  deleteItem,
  duplicateItem,
  moveItem,
  patchItem,
  patchTrack,
  removeTrack,
  reorderTracks,
  rippleDelete,
  separateSound,
  setFormat,
  splitItem,
  trimItem,
} from "./operations";
import {
  assetById,
  defaultTextStyle,
  findItem,
  findTrack,
  hasTrimStart,
  newId,
  timelineDurationInFrames,
  type Asset,
  type AudioRole,
  type BlendMode,
  type Crop,
  type Direction,
  type Effects,
  type FitMode,
  type ImageItem,
  type ImageMotionKind,
  type LookId,
  type Movement,
  type TextAlign,
  type TextAnimationType,
  type TextItem,
  type TextStyle,
  type Timeline,
  type TimelineItem,
  type TrackKind,
  type Transform,
  type TransitionType,
  type VideoItem,
} from "./schema";

export type TextPosition = "top" | "center" | "bottom";

export interface EditChange {
  timeline: Timeline;
  changedItemIds: string[];
  /** What the agent should know about how it was done. */
  note?: string;
}

export interface TimelineReading {
  durationSec: number;
  format: string;
  tracks: {
    id: string;
    kind: string;
    name: string;
    muted: boolean;
    hidden: boolean;
    locked: boolean;
    items: {
      id: string;
      kind: string;
      startSec: number;
      endSec: number;
      text?: string;
      name?: string;
      /** Present on video and audio clips. 0 is silent. */
      volume?: number;
      /** `footage` is the filmed clip's own sound. `separated` is an audio clip that holds a video clip's sound. */
      sound?: "footage" | "separated";
      /** caption, music, sfx, or voice, when the editor knows. */
      role?: string;
      /** Present when the clip isn't played at its own speed. */
      speed?: number;
      speedTo?: number;
      reverse?: boolean;
      freeze?: boolean;
      /** Every property, with times in seconds. Only with detail. */
      props?: Record<string, unknown>;
    }[];
  }[];
  /** Named moments, such as beats. */
  markers?: { id: string; atSec: number; label: string }[];
  /** What is done to the whole video: background, letterbox, grain, loudness. */
  finish?: Timeline["finish"];
  /** Media on the timeline. Only with detail. */
  assets?: { id: string; kind: string; name: string; durationSec: number | null; source: string }[];
}

const seconds = (frames: number) => Math.round((frames / FPS) * 100) / 100;
const frames = (value: number) => Math.max(0, Math.round(value * FPS));

const positionY: Record<TextPosition, number> = { top: -28, center: 0, bottom: 32 };

/** How edit_add_captions draws a line. Older projects have captions like this with no role. */
export const CAPTION_STYLE = { fontSize: 42, background: "rgba(0,0,0,0.55)" } as const;

/** Captions are marked by role. Captions added before roles existed are recognised by their style. */
export const isCaption = (item: TimelineItem): item is TextItem =>
  item.kind === "text" &&
  (item.role === "caption" ||
    (item.role === undefined && item.style.fontSize === CAPTION_STYLE.fontSize && item.style.background === CAPTION_STYLE.background));

const roleOf = (item: TimelineItem) => {
  if (isCaption(item)) return "caption";
  if (item.kind === "audio") return item.role;
  return undefined;
};

const requireItem = (timeline: Timeline, itemId: string) => {
  const found = findItem(timeline, itemId);
  if (!found) throw new Error("That clip is not on the timeline. Read the timeline and use an id from it.");
  return found;
};

const footageSound = (timeline: Timeline, item: TimelineItem) => {
  if (item.kind !== "video") return false;
  const source = assetById(timeline, item.assetId)?.source;
  return source?.type === "video" && source.layer === "source";
};

const itemName = (timeline: Timeline, item: TimelineItem) => {
  if (item.kind === "text") return item.text;
  if (item.kind === "scene") return item.scene.headline;
  if (item.kind === "video" || item.kind === "image" || item.kind === "audio") {
    return assetById(timeline, item.assetId)?.name;
  }
  return undefined;
};

const transitionView = (value: { type: string; durationInFrames: number; direction?: string } | null) =>
  value ? { type: value.type, seconds: seconds(value.durationInFrames), ...(value.direction ? { direction: value.direction } : {}) } : null;

/** How a clip's file is played, when it isn't simply played as it is. */
const timingView = (item: TimelineItem) => {
  if (item.kind === "video" && item.freeze) return { freeze: true };
  if (item.kind !== "video" && item.kind !== "audio") return {};
  const { start, end } = clipSpeeds(item);
  return {
    ...(start !== 1 || end !== 1 ? { speed: start } : {}),
    ...(end !== start ? { speedTo: end } : {}),
    ...(item.kind === "video" && item.reverse ? { reverse: true } : {}),
  };
};

/** Times inside a clip are given as times of the whole timeline, like every other time an agent sees. */
const onTimeline = <T extends { at: number }>(item: TimelineItem, points: readonly T[] | undefined) =>
  points?.map(({ at, ...rest }) => ({ atSec: seconds(item.from + at), ...rest }));

const levelsView = (item: TimelineItem) => {
  if ((item.kind !== "video" && item.kind !== "audio") || !item.levels?.length) return {};
  return {
    levels: item.levels.map(({ at, gain }) => ({ atSec: seconds(item.from + at), db: gain <= 0.001 ? -60 : Math.round(200 * Math.log10(gain)) / 10 })),
  };
};

/** Every editable property of one clip, in seconds, for agents that need more than the map. */
export const itemProps = (item: TimelineItem): Record<string, unknown> => {
  const base: Record<string, unknown> = {
    transitionIn: transitionView(item.transitionIn),
    transitionOut: transitionView(item.transitionOut),
  };
  if (hasTrimStart(item)) base.trimStartSec = seconds(item.trimStart);
  Object.assign(base, timingView(item), levelsView(item));
  if (item.kind === "video") {
    Object.assign(base, { volume: item.volume, fadeInSec: seconds(item.fadeIn ?? 0), fadeOutSec: seconds(item.fadeOut ?? 0) });
  }
  if ((item.kind === "video" || item.kind === "image" || item.kind === "text") && item.keyframes?.length) {
    base.keyframes = onTimeline(item, item.keyframes);
  }
  if (item.kind === "video" || item.kind === "image") {
    Object.assign(base, {
      assetId: item.assetId,
      opacity: item.opacity,
      transform: item.transform,
      motion: item.motion ?? null,
      crop: item.crop ?? null,
      effects: item.effects ?? null,
      blend: item.blend ?? null,
      region: item.region ? { x: item.region.x, y: item.region.y, width: item.region.w, height: item.region.h, radius: item.radius ?? 0 } : null,
    });
  }
  if (item.kind === "text") {
    Object.assign(base, {
      style: item.style,
      transform: item.transform,
      animationIn: transitionView(item.animationIn),
      animationOut: transitionView(item.animationOut),
    });
  }
  if (item.kind === "audio") {
    Object.assign(base, { assetId: item.assetId, volume: item.volume, fadeInSec: seconds(item.fadeIn), fadeOutSec: seconds(item.fadeOut) });
  }
  if (item.kind === "scene") Object.assign(base, { scene: item.scene });
  return base;
};

const sourceLabel = (asset: Asset) => {
  const source = asset.source;
  if (source.type === "upload") return `upload:${source.key}`;
  if (source.type === "video") return `video:${source.videoId}${source.layer ? `:${source.layer}` : ""}`;
  if (source.type === "voice") return `voice:${source.videoId}`;
  if (source.type === "production") return `production:${source.assetId}`;
  if (source.type === "song") return `song:${source.songId}`;
  return `library:${source.id}`;
};

/** A short map the Coach can quote back. Times are seconds. `detail` adds every property and the assets. */
export const readTimeline = (timeline: Timeline, options: { detail?: boolean } = {}): TimelineReading => ({
  durationSec: seconds(timelineDurationInFrames(timeline)),
  format: timeline.format,
  ...(timeline.markers?.length ? { markers: timeline.markers.map(({ id, at, label }) => ({ id, atSec: seconds(at), label })) } : {}),
  ...(timeline.finish ? { finish: timeline.finish } : {}),
  ...(options.detail
    ? {
        assets: timeline.assets.map((asset) => ({
          id: asset.id,
          kind: asset.kind,
          name: asset.name,
          durationSec: asset.durationInFrames == null ? null : seconds(asset.durationInFrames),
          source: sourceLabel(asset),
        })),
      }
    : {}),
  tracks: timeline.tracks.map((track) => ({
    id: track.id,
    kind: track.kind,
    name: track.name,
    muted: track.muted,
    hidden: track.hidden,
    locked: track.locked,
    items: track.items.map((item) => ({
      id: item.id,
      kind: item.kind,
      startSec: seconds(item.from),
      endSec: seconds(item.from + item.durationInFrames),
      text: item.kind === "text" ? item.text : undefined,
      name: itemName(timeline, item),
      ...(item.kind === "video" || item.kind === "audio" ? { volume: item.volume } : {}),
      ...(footageSound(timeline, item) ? { sound: "footage" as const } : {}),
      ...(item.kind === "audio" && assetById(timeline, item.assetId)?.kind === "video" ? { sound: "separated" as const } : {}),
      ...(roleOf(item) ? { role: roleOf(item) } : {}),
      ...timingView(item),
      ...(options.detail ? { props: itemProps(item) } : {}),
    })),
  })),
});

export const addTextEdit = (
  timeline: Timeline,
  input: { text: string; startSec?: number; endSec?: number; position?: TextPosition },
): EditChange => {
  const item = createTextItem(frames(input.startSec ?? 0), input.text);
  if (input.endSec != null) item.durationInFrames = Math.max(1, frames(input.endSec) - item.from);
  item.transform = { ...item.transform, y: positionY[input.position ?? "center"] };
  return { timeline: addItem(timeline, item), changedItemIds: [item.id] };
};

export const updateTextEdit = (
  timeline: Timeline,
  input: { itemId: string; text?: string; position?: TextPosition },
): EditChange => {
  const found = requireItem(timeline, input.itemId);
  if (found.item.kind !== "text") throw new Error("That clip is not a title.");
  const next = patchItem(timeline, input.itemId, {
    text: input.text ?? found.item.text,
    transform: input.position ? { ...found.item.transform, y: positionY[input.position] } : found.item.transform,
  });
  return { timeline: next, changedItemIds: [input.itemId] };
};

export const trimEdit = (timeline: Timeline, input: { itemId: string; startSec?: number; endSec?: number }): EditChange => {
  requireItem(timeline, input.itemId);
  if (input.startSec == null && input.endSec == null) throw new Error("Pass a start or an end, in seconds.");
  let next = timeline;
  if (input.startSec != null) next = trimItem(next, input.itemId, "start", frames(input.startSec));
  if (input.endSec != null) next = trimItem(next, input.itemId, "end", frames(input.endSec));
  return { timeline: next, changedItemIds: [input.itemId] };
};

export const splitEdit = (timeline: Timeline, input: { itemId: string; atSec: number }): EditChange => {
  const found = requireItem(timeline, input.itemId);
  const at = frames(input.atSec);
  if (at <= found.item.from || at >= found.item.from + found.item.durationInFrames) {
    throw new Error("Split inside the clip, not on its edge.");
  }
  const before = new Set(found.track.items.map((item) => item.id));
  const next = splitItem(timeline, input.itemId, at);
  const created = findItem(next, input.itemId);
  const track = created ? findTrack(next, created.track.id) : null;
  const added = track?.items.find((item) => !before.has(item.id));
  return { timeline: next, changedItemIds: added ? [input.itemId, added.id] : [input.itemId] };
};

export const removeEdit = (timeline: Timeline, input: { itemId: string; ripple?: boolean }): EditChange => {
  requireItem(timeline, input.itemId);
  const next = input.ripple ? rippleDelete(timeline, input.itemId) : deleteItem(timeline, input.itemId);
  return { timeline: next, changedItemIds: [input.itemId] };
};

export const moveEdit = (timeline: Timeline, input: { itemId: string; startSec?: number; trackId?: string }): EditChange => {
  const found = requireItem(timeline, input.itemId);
  if (input.trackId && !findTrack(timeline, input.trackId)) throw new Error("That track is not on the timeline.");
  const from = input.startSec != null ? frames(input.startSec) : found.item.from;
  return { timeline: moveItem(timeline, input.itemId, from, input.trackId), changedItemIds: [input.itemId] };
};

export const addMusicEdit = (
  timeline: Timeline,
  asset: Asset,
  input: { startSec?: number; volume?: number; fadeInSec?: number; fadeOutSec?: number; role?: AudioRole; durationSec?: number; sourceStartSec?: number },
): EditChange => {
  if (asset.kind !== "audio") throw new Error("That file is not audio.");
  const sfx = input.role === "sfx";
  const item = createAudioItem(asset, frames(input.startSec ?? 0));
  item.role = input.role ?? "music";
  item.volume = input.volume ?? (sfx ? 1 : 0.35);
  item.fadeIn = frames(input.fadeInSec ?? (sfx ? 0 : 0.4));
  item.fadeOut = frames(input.fadeOutSec ?? (sfx ? 0 : 0.6));
  if (input.sourceStartSec) {
    const skipped = frames(input.sourceStartSec);
    if (skipped >= item.durationInFrames) throw new Error(`That file is only ${(item.durationInFrames / FPS).toFixed(1)} s long.`);
    item.trimStart = skipped;
    item.durationInFrames -= skipped;
  }
  let note: string | undefined;
  if (input.durationSec != null) item.durationInFrames = Math.max(1, Math.min(item.durationInFrames, frames(input.durationSec)));
  else if (!sfx) {
    // A song is nearly always longer than the cut, and would leave an empty screen after the last shot.
    const pictureEnd = Math.max(0, ...timeline.tracks.filter((track) => track.kind === "visual").flatMap((track) => track.items.map((entry) => entry.from + entry.durationInFrames)));
    if (pictureEnd > item.from && item.from + item.durationInFrames > pictureEnd) {
      item.durationInFrames = pictureEnd - item.from;
      note = "The music stops with the picture. If the cut gets longer, pull its end out with edit_trim.";
    }
  }
  const next = addItem(addAsset(timeline, asset), item);
  return { timeline: next, changedItemIds: [item.id], note };
};

export const setVolumeEdit = (
  timeline: Timeline,
  input: { itemId?: string; trackId?: string; volume?: number; muted?: boolean },
): EditChange => {
  if (input.trackId) {
    const track = findTrack(timeline, input.trackId);
    if (!track) throw new Error("That track is not on the timeline.");
    return {
      timeline: patchTrack(timeline, input.trackId, { muted: input.muted ?? true }),
      changedItemIds: track.items.map((item) => item.id),
    };
  }
  if (!input.itemId || input.volume == null) throw new Error("Pass an item and a volume, or a track to mute.");
  const found = requireItem(timeline, input.itemId);
  if (found.item.kind !== "audio" && found.item.kind !== "video") throw new Error("Only audio and video have volume.");
  return {
    timeline: patchItem(timeline, input.itemId, { volume: input.volume }),
    changedItemIds: [input.itemId],
  };
};

export const addCaptionsEdit = (
  timeline: Timeline,
  lines: { text: string; startSec: number; endSec: number }[],
): EditChange => {
  const usable = lines.filter((line) => line.text.trim() && line.endSec > line.startSec);
  if (usable.length === 0) throw new Error("There is no speech to caption.");
  let next = timeline;
  const changedItemIds: string[] = [];
  for (const line of usable) {
    const item = createTextItem(frames(line.startSec), line.text.trim());
    item.durationInFrames = Math.max(1, frames(line.endSec) - item.from);
    item.style = { ...defaultTextStyle(), ...CAPTION_STYLE };
    item.transform = { ...item.transform, y: positionY.bottom };
    item.role = "caption";
    next = addItem(next, item);
    changedItemIds.push(item.id);
  }
  return { timeline: next, changedItemIds };
};

/** Spreads a transcript across the video, a few words at a time. */
export const captionLinesFromTranscript = (text: string, durationSec: number) => {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0 || durationSec <= 0) return [];
  const lines: { text: string; startSec: number; endSec: number }[] = [];
  const size = 4;
  for (let index = 0; index < words.length; index += size) {
    lines.push({ text: words.slice(index, index + size).join(" "), startSec: 0, endSec: 0 });
  }
  const slice = durationSec / lines.length;
  return lines.map((line, index) => ({
    text: line.text,
    startSec: Math.round(index * slice * 100) / 100,
    endSec: Math.round((index + 1) * slice * 100) / 100,
  }));
};

// ---------- Project and tracks ----------

export const setFormatEdit = (timeline: Timeline, format: VideoFormat): EditChange => ({
  timeline: setFormat(timeline, format),
  changedItemIds: [],
});

const requireTrack = (timeline: Timeline, trackId: string) => {
  const track = findTrack(timeline, trackId);
  if (!track) throw new Error("That track is not on the timeline. Read the timeline and use a track id from it.");
  return track;
};

export const addTrackEdit = (timeline: Timeline, input: { kind: TrackKind; name?: string; index?: number }): EditChange => {
  let next = addTrack(timeline, input.kind, input.name?.trim() || undefined);
  const added = next.tracks[next.tracks.length - 1];
  if (input.index != null) next = reorderTracks(next, added.id, input.index);
  return { timeline: next, changedItemIds: [], ...{ trackId: added.id } } as EditChange & { trackId: string };
};

export const updateTrackEdit = (
  timeline: Timeline,
  input: { trackId: string; name?: string; muted?: boolean; hidden?: boolean; locked?: boolean },
): EditChange => {
  const track = requireTrack(timeline, input.trackId);
  const patch: { name?: string; muted?: boolean; hidden?: boolean; locked?: boolean } = {};
  if (input.name != null && input.name.trim()) patch.name = input.name.trim().slice(0, 60);
  if (input.muted != null) patch.muted = input.muted;
  if (input.hidden != null) patch.hidden = input.hidden;
  if (input.locked != null) patch.locked = input.locked;
  if (Object.keys(patch).length === 0) throw new Error("Pass name, muted, hidden, or locked.");
  return { timeline: patchTrack(timeline, track.id, patch), changedItemIds: track.items.map((item) => item.id) };
};

export const removeTrackEdit = (timeline: Timeline, input: { trackId: string }): EditChange => {
  const track = requireTrack(timeline, input.trackId);
  return { timeline: removeTrack(timeline, track.id), changedItemIds: track.items.map((item) => item.id) };
};

export const reorderTrackEdit = (timeline: Timeline, input: { trackId: string; index: number }): EditChange => {
  requireTrack(timeline, input.trackId);
  return { timeline: reorderTracks(timeline, input.trackId, input.index), changedItemIds: [] };
};

// ---------- Clips ----------

export const duplicateEdit = (timeline: Timeline, input: { itemId: string; startSec?: number; trackId?: string }): EditChange => {
  const found = requireItem(timeline, input.itemId);
  const before = new Set(found.track.items.map((item) => item.id));
  let next = duplicateItem(timeline, input.itemId);
  const copy = findTrack(next, found.track.id)?.items.find((item) => !before.has(item.id));
  if (!copy) throw new Error("Couldn't copy that clip.");
  if (input.startSec != null || input.trackId) {
    next = moveItem(next, copy.id, input.startSec != null ? frames(input.startSec) : copy.from, input.trackId);
  }
  return { timeline: next, changedItemIds: [copy.id] };
};

export const crossfadeEdit = (timeline: Timeline, input: { firstId: string; secondId: string; seconds?: number }): EditChange => {
  const first = requireItem(timeline, input.firstId);
  const second = requireItem(timeline, input.secondId);
  if (first.track.id !== second.track.id) throw new Error("Both clips must be on the same track.");
  return makeCut(timeline, { firstId: input.firstId, secondId: input.secondId, kind: "fade", frames: frames(input.seconds ?? 0.4), method: "overlap" });
};

export type TransitionEdge = "in" | "out" | "both";

/** These cover the whole frame, so they only make sense on a picture that fills it. */
const WHOLE_FRAME: readonly TransitionType[] = ["dip-black", "dip-white", "flash", "light-leak"];

export const transitionEdit = (
  timeline: Timeline,
  input: { itemId: string; edge?: TransitionEdge; type: TransitionType | "none"; seconds?: number; direction?: Direction },
): EditChange => {
  const found = requireItem(timeline, input.itemId);
  if (found.item.kind === "audio") throw new Error("Audio fades in and out instead. Use edit_set_audio.");
  const { item } = found;
  if (input.type !== "none" && WHOLE_FRAME.includes(input.type) && (item.kind === "text" || (item.kind !== "scene" && item.region))) {
    throw new Error(`${input.type} covers the whole frame, so it is for clips that fill it. Use fade here.`);
  }
  const value =
    input.type === "none"
      ? null
      : { type: input.type, durationInFrames: Math.max(1, Math.min(90, frames(input.seconds ?? 0.4))), ...(input.direction ? { direction: input.direction } : {}) };
  const edge = input.edge ?? "both";
  const patch: Partial<TimelineItem> = {};
  if (edge === "in" || edge === "both") patch.transitionIn = value;
  if (edge === "out" || edge === "both") patch.transitionOut = value;
  return { timeline: patchItem(timeline, input.itemId, patch), changedItemIds: [input.itemId] };
};

export const transformEdit = (
  timeline: Timeline,
  input: {
    itemId: string;
    x?: number;
    y?: number;
    scale?: number;
    rotation?: number;
    fit?: FitMode;
    opacity?: number;
    fillFrame?: boolean;
  },
): EditChange => {
  const found = requireItem(timeline, input.itemId);
  const item = found.item;
  if (item.kind !== "video" && item.kind !== "image" && item.kind !== "text") {
    throw new Error("Only video, picture, and text clips can be moved, scaled, or rotated.");
  }
  let transform: Transform = { ...item.transform };
  // Same as the inspector's Fill frame: centred, unscaled, unrotated, covering the frame.
  if (input.fillFrame) transform = { ...transform, x: 0, y: 0, scale: 1, rotation: 0, fit: "cover" };
  if (input.x != null) transform.x = input.x;
  if (input.y != null) transform.y = input.y;
  if (input.scale != null) transform.scale = Math.max(0.05, Math.min(10, input.scale));
  if (input.rotation != null) transform.rotation = input.rotation;
  if (input.fit) transform.fit = input.fit;
  // Video always covers the frame (the renderer and inspector clamp it the same way).
  if (item.kind === "video") transform = coverFrame(transform);
  const patch: Partial<TimelineItem> = { transform };
  if (input.opacity != null) {
    if (item.kind === "text") throw new Error("Text has no opacity. Change its color instead.");
    (patch as { opacity?: number }).opacity = Math.max(0, Math.min(1, input.opacity));
  }
  return { timeline: patchItem(timeline, input.itemId, patch), changedItemIds: [input.itemId] };
};

export interface TextStyleInput {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  /** null clears the box behind the words. */
  background?: string | null;
  align?: TextAlign;
  position?: TextPosition;
  animationIn?: { type: TextAnimationType; seconds?: number };
  animationOut?: { type: TextAnimationType; seconds?: number };
  uppercase?: boolean;
  italic?: boolean;
  letterSpacing?: number;
  /** A line around the letters. null removes it. */
  outline?: TextStyle["outline"] | null;
  shadow?: string | null;
  /** Corner rounding of the box. */
  radius?: number;
}

const styledText = (item: TextItem, input: TextStyleInput): Partial<TimelineItem> => {
  const style: TextStyle = { ...item.style };
  if (input.fontFamily?.trim()) style.fontFamily = input.fontFamily.trim();
  if (input.fontSize != null) style.fontSize = Math.max(8, Math.min(400, input.fontSize));
  if (input.fontWeight != null) style.fontWeight = Math.max(100, Math.min(900, Math.round(input.fontWeight / 100) * 100));
  if (input.color?.trim()) style.color = input.color.trim();
  if (input.background !== undefined) style.background = input.background === null || input.background.trim() === "" ? null : input.background.trim();
  if (input.align) style.align = input.align;
  if (input.uppercase != null) style.uppercase = input.uppercase || undefined;
  if (input.italic != null) style.italic = input.italic || undefined;
  if (input.letterSpacing != null) style.letterSpacing = Math.max(-10, Math.min(40, input.letterSpacing)) || undefined;
  if (input.outline !== undefined) style.outline = input.outline ?? undefined;
  if (input.shadow !== undefined) style.shadow = input.shadow?.trim() || undefined;
  if (input.radius != null) style.radius = Math.max(0, Math.min(400, input.radius)) || undefined;
  const patch: Partial<TextItem> = { style };
  if (input.position) patch.transform = { ...item.transform, y: positionY[input.position] };
  const animation = (value: { type: TextAnimationType; seconds?: number }, current: TextItem["animationIn"]) => ({
    type: value.type,
    durationInFrames: value.type === "none" ? 0 : Math.min(90, frames(value.seconds ?? current.durationInFrames / FPS)),
  });
  if (input.animationIn) patch.animationIn = animation(input.animationIn, item.animationIn);
  if (input.animationOut) patch.animationOut = animation(input.animationOut, item.animationOut);
  return patch as Partial<TimelineItem>;
};

export const styleTextEdit = (timeline: Timeline, input: { itemIds: string[] } & TextStyleInput): EditChange => {
  if (input.itemIds.length === 0) throw new Error("Pass at least one text clip id.");
  let next = timeline;
  for (const itemId of input.itemIds) {
    const found = requireItem(next, itemId);
    if (found.item.kind !== "text") throw new Error(`${itemId} is not a text clip.`);
    next = patchItem(next, itemId, styledText(found.item, input));
  }
  return { timeline: next, changedItemIds: input.itemIds };
};

const captionIds = (timeline: Timeline) => timeline.tracks.flatMap((track) => track.items.filter(isCaption).map((item) => item.id));

export const styleCaptionsEdit = (timeline: Timeline, input: TextStyleInput): EditChange => {
  const itemIds = captionIds(timeline);
  if (itemIds.length === 0) throw new Error("There are no captions on this timeline. Add them with edit_add_captions.");
  return styleTextEdit(timeline, { ...input, itemIds });
};

export const removeCaptionsEdit = (timeline: Timeline): EditChange => {
  const itemIds = captionIds(timeline);
  if (itemIds.length === 0) throw new Error("There are no captions on this timeline.");
  let next = timeline;
  for (const itemId of itemIds) next = deleteItem(next, itemId);
  return { timeline: next, changedItemIds: itemIds };
};

export const audioEdit = (
  timeline: Timeline,
  input: { itemId: string; volume?: number; fadeInSec?: number; fadeOutSec?: number; role?: AudioRole },
): EditChange => {
  const found = requireItem(timeline, input.itemId);
  if (found.item.kind !== "audio" && found.item.kind !== "video") throw new Error("Only audio and video clips have sound.");
  const patch: Record<string, unknown> = {};
  if (input.volume != null) patch.volume = Math.max(0, Math.min(2, input.volume));
  const longest = found.item.durationInFrames;
  if (input.fadeInSec != null) patch.fadeIn = Math.min(longest, frames(input.fadeInSec));
  if (input.fadeOutSec != null) patch.fadeOut = Math.min(longest, frames(input.fadeOutSec));
  if (input.role && found.item.kind === "audio") patch.role = input.role;
  if (Object.keys(patch).length === 0) throw new Error("Pass volume, fadeInSec, fadeOutSec, or role.");
  return { timeline: patchItem(timeline, input.itemId, patch as Partial<TimelineItem>), changedItemIds: [input.itemId] };
};

/** The sound becomes a clip of its own on an audio track. Its id is the second changed id. */
export const separateSoundEdit = (timeline: Timeline, input: { itemId: string }): EditChange => {
  requireItem(timeline, input.itemId);
  const separated = separateSound(timeline, input.itemId);
  return { timeline: separated.timeline, changedItemIds: [input.itemId, separated.soundId] };
};

export const imageMotionEdit = (
  timeline: Timeline,
  input: { itemId: string; motion: ImageMotionKind | "none"; amount?: number },
): EditChange => {
  const found = requireItem(timeline, input.itemId);
  if (found.item.kind !== "image" && found.item.kind !== "video") throw new Error("Only video and picture clips have a camera move.");
  const motion = input.motion === "none" ? undefined : { kind: input.motion, amount: Math.max(0, Math.min(0.5, input.amount ?? 0.12)) };
  return { timeline: patchItem(timeline, input.itemId, { motion } as Partial<TimelineItem>), changedItemIds: [input.itemId] };
};

const requirePicture = (timeline: Timeline, itemId: string, what: string): VideoItem | ImageItem => {
  const { item } = requireItem(timeline, itemId);
  if (item.kind !== "video" && item.kind !== "image") throw new Error(`Only video and picture clips can be ${what}.`);
  return item;
};

/**
 * Keeps part of a clip's picture. `ratio` takes the largest middle part of that shape, which needs the
 * media's size: `media` when the caller looked it up, or else what the timeline knows.
 */
export const cropEdit = (
  timeline: Timeline,
  input: { itemId: string; rect?: Partial<Crop>; ratio?: CropRatio; media?: Size; fit?: FitMode; reset?: boolean },
): EditChange => {
  const item = requirePicture(timeline, input.itemId, "cropped");
  const patch: Partial<VideoItem> = {};
  const asset = assetById(timeline, item.assetId);
  const media = input.media ?? (asset?.width && asset.height ? { width: asset.width, height: asset.height } : null);
  const unknownSize = "The size of that file isn't known here. Call edit_crop on its own, or pass x, y, width and height without fit.";
  if (input.fit) patch.transform = { ...item.transform, fit: input.fit };
  if (input.reset) patch.crop = undefined;
  else if (input.ratio) {
    if (!media) throw new Error(unknownSize);
    patch.crop = tidyCrop(cropToRatio(input.ratio, media));
  } else if (input.rect) {
    const from = item.crop ?? { x: 0, y: 0, w: 100, h: 100 };
    const next = { ...from, ...input.rect };
    if (next.x + next.w > 100.01 || next.y + next.h > 100.01) {
      throw new Error("That crop goes past the edge of the picture. x + width and y + height can be 100 at most.");
    }
    patch.crop = tidyCrop(next);
  }
  const crop = "crop" in patch ? patch.crop : item.crop;
  if (crop && input.fit === "contain" && !media) throw new Error(unknownSize);
  const cropped = patchItem(timeline, input.itemId, patch);
  // A size that was looked up is kept: the crop is drawn by it.
  const assets = input.media
    ? cropped.assets.map((asset) => (asset.id === item.assetId ? { ...asset, ...input.media } : asset))
    : cropped.assets;
  return { timeline: { ...cropped, assets }, changedItemIds: [input.itemId] };
};

export interface EffectsInput extends Omit<Effects, "look" | "movement" | "key"> {
  look?: LookId | "none";
  movement?: Movement | "none";
  key?: Effects["key"] | "none";
}

/** Changes the effects that are passed and keeps the others. Without itemIds, every video and picture clip. */
export const effectsEdit = (timeline: Timeline, input: { itemIds?: string[]; reset?: boolean; effects: EffectsInput; blend?: BlendMode | "normal" }): EditChange => {
  const itemIds =
    input.itemIds ??
    timeline.tracks
      .filter((track) => !track.locked)
      .flatMap((track) => track.items.flatMap((item) => (item.kind === "video" || item.kind === "image" ? [item.id] : [])));
  if (itemIds.length === 0) throw new Error("There is no video or picture clip on this timeline.");
  const given = Object.fromEntries(Object.entries(input.effects).filter(([, value]) => value !== undefined)) as EffectsInput;
  let next = timeline;
  for (const itemId of itemIds) {
    const item = requirePicture(next, itemId, "given effects");
    const { look, movement, key, ...rest } = { ...(input.reset ? {} : item.effects), ...given };
    const effects = tidyEffects({
      ...rest,
      ...(look && look !== "none" ? { look } : {}),
      ...(movement && movement !== "none" ? { movement } : {}),
      ...(key && key !== "none" ? { key } : {}),
    });
    const blend = input.blend ?? (input.reset ? "normal" : item.blend);
    next = patchItem(next, itemId, { effects, blend: blend === "normal" ? undefined : blend } as Partial<TimelineItem>);
  }
  return { timeline: next, changedItemIds: itemIds };
};

const mainTrackEnd = (timeline: Timeline) => Math.max(0, ...(mainTrack(timeline)?.items ?? []).map((item) => item.from + item.durationInFrames));

export type MediaPlacement = "end" | "over" | "insert";

/** The same file from a later moment. Pictures have no moments. */
const fromMoment = (timeline: Timeline, itemId: string, asset: Asset, start: number, wanted?: number): Timeline => {
  const { item } = requireItem(timeline, itemId);
  if (!hasTrimStart(item)) return timeline;
  const total = asset.durationInFrames;
  if (total != null && start >= total) throw new Error(`That file is only ${seconds(total)} s long. Pass a smaller sourceStartSec.`);
  const left = total == null ? undefined : total - start;
  const length = Math.min(wanted ?? left ?? item.durationInFrames, left ?? Infinity);
  return patchItem(timeline, itemId, { trimStart: start, durationInFrames: Math.max(1, length) } as Partial<TimelineItem>);
};

/** Puts a picture, clip, or sound on the timeline. The asset is new; the caller builds it from an upload or a video. */
export const addMediaEdit = (
  timeline: Timeline,
  asset: Asset,
  input: { startSec?: number; durationSec?: number; sourceStartSec?: number; trackId?: string; role?: AudioRole; placement?: MediaPlacement },
): EditChange => {
  const from = frames(input.startSec ?? 0);
  const start = frames(input.sourceStartSec ?? 0);
  const wanted = input.durationSec != null ? Math.max(1, frames(input.durationSec)) : undefined;
  if (input.placement === "insert") {
    if (asset.kind === "audio") throw new Error("placement is for videos and pictures. Pass startSec for a sound.");
    const at = Math.min(from, mainTrackEnd(timeline));
    const length = Math.min(wanted ?? Infinity, asset.durationInFrames == null ? Infinity : asset.durationInFrames - start);
    const room = Number.isFinite(length) ? Math.max(1, length) : 90;
    const opened = insertTime(timeline, at, room);
    const item = asset.kind === "image" ? createImageItem(asset, at) : createVideoItem(asset, at);
    item.durationInFrames = room;
    if (item.kind === "video") item.trimStart = start;
    return {
      timeline: addItem(addAsset(opened, asset), item, mainTrack(opened)?.id),
      changedItemIds: [item.id],
      note: `Everything from ${seconds(at)} s on moved ${seconds(room)} s later to make room.`,
    };
  }
  if (input.placement) {
    if (asset.kind === "audio") throw new Error("placement is for videos and pictures. Pass startSec for a sound.");
    // A later part of the file decides its own length below, so the placing only needs a start.
    const length = wanted ?? (start > 0 && asset.durationInFrames != null ? Math.max(1, asset.durationInFrames - start) : undefined);
    const placed =
      input.placement === "end" ? appendAtMainTrackEnd(timeline, asset, length) : placeOverMainTrack(timeline, asset, from, length);
    return { timeline: start ? fromMoment(placed.timeline, placed.itemId, asset, start, wanted) : placed.timeline, changedItemIds: [placed.itemId] };
  }
  const item: TimelineItem =
    asset.kind === "image" ? createImageItem(asset, from) : asset.kind === "video" ? createVideoItem(asset, from) : createAudioItem(asset, from);
  if (input.durationSec != null) item.durationInFrames = Math.max(1, frames(input.durationSec));
  if (item.kind === "audio" && input.role) item.role = input.role;
  const next = addItem(addAsset(timeline, asset), item, input.trackId);
  return { timeline: start ? fromMoment(next, item.id, asset, start, wanted) : next, changedItemIds: [item.id] };
};

/** Another file in the same place, for the same time, with the same move, look and transitions. */
export const replaceMediaEdit = (timeline: Timeline, asset: Asset, input: { itemId: string; sourceStartSec?: number }): EditChange => {
  const { item } = requireItem(timeline, input.itemId);
  if (item.kind !== asset.kind) throw new Error(`That clip is ${item.kind === "audio" ? "a sound" : `a ${item.kind}`}, so it can only be replaced with another one. Use edit_add_media for a ${asset.kind}.`);
  if (item.kind !== "video" && item.kind !== "image" && item.kind !== "audio") throw new Error("That clip has no file to replace.");
  const start = frames(input.sourceStartSec ?? 0);
  const left = asset.durationInFrames == null ? Infinity : asset.durationInFrames - start;
  if (left < 1) throw new Error("sourceStartSec is past the end of that file.");
  const used = item.kind === "image" ? item.durationInFrames : Math.min(item.durationInFrames, left);
  const next = patchItem(addAsset(timeline, asset), item.id, {
    assetId: asset.id,
    durationInFrames: used,
    ...(item.kind === "image" ? {} : { trimStart: start, speed: undefined, speedTo: undefined }),
    ...(item.kind === "video" ? { reverse: undefined, freeze: undefined, crop: undefined } : {}),
  } as Partial<TimelineItem>);
  return {
    timeline: next,
    changedItemIds: [item.id],
    note: used < item.durationInFrames ? `The new file is shorter, so the clip is now ${seconds(used)} s and leaves a gap after it. Close it with edit_cut_range.` : undefined,
  };
};

export const newAssetId = () => newId();
