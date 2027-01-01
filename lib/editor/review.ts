/** What a review looks at: which frames are drawn, how they are laid out on a sheet, and how ffmpeg's measurements are read. */
import type { VideoFormat } from "@/lib/video/schema";
import { mainTrack } from "./append-shot";
import { endOf, inSeconds } from "./cuts";
import { addAsset, addItem, createVideoItem } from "./operations";
import { emptyTimeline, timelineDurationInFrames, type Asset, type AssetSource, type Timeline } from "./schema";

export const EDIT_REVIEW_MODE = "editor-review";

/** What the person asked to have looked at. Kept on the job. */
export type ReviewRequest =
  | { of: "edit"; projectId: string; from?: number; to?: number; frames?: number }
  | { of: "media"; asset: { kind: "video" | "audio"; source: AssetSource; name: string }; frames?: number };

export interface ReviewFrame {
  frame: number;
  label: string;
}

const clockLabel = (frame: number) => `${inSeconds(frame).toFixed(2)}s`;

/** About evenly spaced, and always with the first and last. */
const spread = <T>(values: readonly T[], count: number): T[] => {
  if (values.length <= count) return [...values];
  if (count <= 1) return values.slice(0, 1);
  return Array.from({ length: count }, (_, index) => values[Math.round((index * (values.length - 1)) / (count - 1))]!);
};

const evenly = (from: number, to: number, count: number) =>
  Array.from({ length: count }, (_, index) => Math.min(to - 1, Math.round(from + ((to - from) * (index + 0.5)) / count)));

/**
 * The frames worth seeing. Each cut is shown by the last frame before it and the first after it, which is
 * where a jump, a repeat or a mismatch shows, and the longest stretches between are filled in.
 */
export const framesToReview = (timeline: Timeline, options: { from?: number; to?: number; frames?: number } = {}): ReviewFrame[] => {
  const total = timelineDurationInFrames(timeline);
  const from = Math.min(total - 1, Math.max(0, options.from ?? 0));
  const to = Math.max(from + 1, Math.min(total, options.to ?? total));
  const shots = [...(mainTrack(timeline)?.items ?? [])].sort((a, b) => a.from - b.from);
  const cuts = shots.slice(1).flatMap((shot, index) => {
    if (shot.from <= from || shot.from >= to) return [];
    const before = shots[index]!;
    const length = shot.transitionIn?.durationInFrames ?? 0;
    return [{ out: Math.max(from, shot.from - 1), middle: length > 4 ? shot.from + Math.floor(length / 2) : null, into: Math.min(to - 1, shot.from + length), number: index + 1, overlap: endOf(before) > shot.from }];
  });
  const most = options.frames ?? Math.min(24, Math.max(8, cuts.length * 2 + 4));
  const picked = new Map<number, string>();
  const note = (frame: number, what: string) => {
    if (!picked.has(frame)) picked.set(frame, `${clockLabel(frame)}${what}`);
  };
  note(from, "");
  note(to - 1, " end");
  const room = most - picked.size;
  const each = cuts.length * 2 <= room;
  for (const cut of spread(cuts, each ? cuts.length : room)) {
    if (each) note(cut.out, ` ${cut.number}|`);
    note(cut.into, ` |${cut.number + 1}`);
  }
  if (each) for (const cut of cuts) if (cut.middle !== null && picked.size < most) note(cut.middle, " mix");
  // Whatever is left goes to the widest gaps.
  while (picked.size < Math.min(most, to - from)) {
    const known = [...picked.keys()].sort((a, b) => a - b);
    const widest = known.slice(1).reduce((best, frame, index) => (frame - known[index]! > best.size ? { size: frame - known[index]!, at: known[index]! } : best), { size: 0, at: 0 });
    if (widest.size < 2) break;
    note(widest.at + Math.round(widest.size / 2), "");
  }
  return [...picked].map(([frame, label]) => ({ frame, label })).sort((a, b) => a.frame - b.frame);
};

/** A single file as a timeline of its own, so that it is drawn and timed the way an edit is. */
export const mediaTimeline = (asset: Omit<Asset, "id">, shape: { width: number | null; height: number | null }): Timeline => {
  const ratio = (shape.width ?? 9) / (shape.height ?? 16);
  const format: VideoFormat = ratio > 1.2 ? "16:9" : ratio < 0.8 ? "9:16" : "1:1";
  const whole: Asset = { ...asset, id: "media" };
  const item = createVideoItem(whole, 0);
  // All of the picture, whatever its shape.
  item.transform = { ...item.transform, fit: "contain" };
  return addItem(addAsset(emptyTimeline(format), whole), item);
};

export const mediaFrames = (durationInFrames: number, count = 16): ReviewFrame[] =>
  [...new Set(evenly(0, Math.max(1, durationInFrames), Math.min(count, Math.max(1, durationInFrames))))].map((frame) => ({ frame, label: clockLabel(frame) }));

/** Rows and columns that stay sharp at the size a model sees a picture. */
export const sheetLayout = (format: string) => {
  if (format === "9:16" || format === "4:5") return { columns: 6, rows: 2, width: 256 };
  if (format === "16:9") return { columns: 4, rows: 4, width: 384 };
  return { columns: 5, rows: 3, width: 304 };
};

// ---------- Reading ffmpeg ----------

export interface Stretch {
  startSec: number;
  endSec: number;
}

const round = (value: number, places = 2) => Number(value.toFixed(places));

/** Pairs "…_start: 1.2" with "…_end: 3.4". A stretch still open at the end runs to the end. */
export const readStretches = (log: string, name: "silence" | "freeze" | "black", totalSec: number): Stretch[] => {
  if (name === "black") {
    return [...log.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)].map((match) => ({ startSec: round(Number(match[1])), endSec: round(Number(match[2])) }));
  }
  const found: Stretch[] = [];
  let open: number | null = null;
  for (const match of log.matchAll(new RegExp(`${name}_(start|end):\\s*(-?[\\d.]+)`, "g"))) {
    const at = Math.max(0, Number(match[2]));
    if (match[1] === "start") open = at;
    else if (open !== null) {
      found.push({ startSec: round(open), endSec: round(at) });
      open = null;
    }
  }
  if (open !== null && totalSec - open > 0.05) found.push({ startSec: round(open), endSec: round(totalSec) });
  return found;
};

/** What lies between the silences. */
export const soundsBetween = (silences: readonly Stretch[], totalSec: number): Stretch[] => {
  const sounds: Stretch[] = [];
  let reached = 0;
  for (const silence of silences) {
    if (silence.startSec - reached > 0.05) sounds.push({ startSec: round(reached), endSec: silence.startSec });
    reached = Math.max(reached, silence.endSec);
  }
  if (totalSec - reached > 0.05) sounds.push({ startSec: round(reached), endSec: round(totalSec) });
  return sounds;
};

export const readShotChanges = (log: string) => [...log.matchAll(/pts_time:([\d.]+)/g)].map((match) => round(Number(match[1])));

export interface Loudness {
  /** Loudness of the whole thing. Null when it is silent. */
  lufs: number | null;
  truePeakDb: number | null;
  /** How far the quiet and loud parts are apart, in LU. */
  range: number | null;
  /** The loudest moment of each second, to see where it swells and drops. */
  overTime: { atSec: number; lufs: number }[];
}

/** Reads ebur128's log: a line every tenth of a second, and a summary at the end. */
export const readLoudness = (log: string, offsetSec = 0): Loudness => {
  const summary = log.slice(Math.max(0, log.lastIndexOf("Summary:")));
  const figure = (pattern: RegExp) => {
    const value = Number(summary.match(pattern)?.[1]);
    return Number.isFinite(value) ? value : null;
  };
  const whole = figure(/\bI:\s+(-?[\d.]+|-inf) LUFS/);
  const overTime: Loudness["overTime"] = [];
  for (const match of log.matchAll(/\bt:\s*([\d.]+)\s.*?\bM:\s*(-?[\d.]+)/g)) {
    // The loudest moment of each second: the first readings of a file are empty while the meter fills.
    const atSec = round(Math.floor(Number(match[1]) - 0.001) + offsetSec);
    const lufs = Math.max(-70, round(Number(match[2]), 1));
    const last = overTime.at(-1);
    if (last?.atSec === atSec) last.lufs = Math.max(last.lufs, lufs);
    else overTime.push({ atSec, lufs });
  }
  const silent = whole === null || whole <= -69.9;
  return { lufs: silent ? null : whole, truePeakDb: silent ? null : figure(/Peak:\s+(-?[\d.]+) dBFS/), range: silent ? null : figure(/\bLRA:\s+(-?[\d.]+) LU/), overTime };
};

export interface ReviewResult {
  of: "edit" | "media";
  name: string;
  /** The edit's version when it was reviewed. */
  version?: number;
  startSec: number;
  endSec: number;
  sheets: number;
  frames: { atSec: number; label: string }[];
  hasWave: boolean;
  /** When the picture changes to another shot, as a detector sees it. */
  shotChangesSec?: number[];
  black?: Stretch[];
  frozen?: Stretch[];
  /** The loudness the export will be brought to, when one is set. */
  exportLoudness?: number;
  sound: (Loudness & { silences: Stretch[]; sounding: Stretch[] }) | null;
  beats?: { bpm: number; firstBeatSec: number; confidence: number } | null;
}
