/**
 * Which stretches of a character's clips make the base footage for a Twin Video, and how the picture
 * is framed. Pure: the worker renders what this returns with ffmpeg.
 *
 * Rules:
 * - A script shorter than the longest clip plays one continuous stretch, starting somewhere different
 *   each time so the videos don't all open the same way.
 * - A longer script chains stretches from several clips. A stretch only ends, starts, or turns around
 *   at a still pause between sentences, and two clips meet with a short crossfade.
 * - When the footage runs out, the chain plays backward and then forward again (ping-pong). It turns
 *   around on a pause, where the person is still, so the reversal is not seen as a gesture undone.
 */
import { TWIN_CROSSFADE_SECONDS, TWIN_MIN_SHORT_SIDE, type TwinFaceBox } from "./types";

export interface PlannerClip {
  id: string;
  usableStart: number;
  usableEnd: number;
  pauses: readonly number[];
}

/**
 * One stretch of one clip. A reversed piece plays from `to` back to `from`.
 * `join` is how it meets the piece before it: the first piece has none, a crossfade joins two
 * different moments, and a turn continues the same frame in the other direction.
 */
export interface BasePiece {
  clipId: string;
  from: number;
  to: number;
  reverse: boolean;
  join: "none" | "crossfade" | "turn";
}

export interface BasePlan {
  pieces: BasePiece[];
  /** Seconds the joined footage runs. */
  seconds: number;
}

export class TwinPlanError extends Error {}

/** Footage runs a little past the speech, so the lip-sync model never runs short. */
export const BASE_PAD_SECONDS = 0.4;
/** The shortest stretch worth joining. Shorter ones read as a stutter. */
const MIN_PIECE = 1;
const EPSILON = 1e-6;

/** A small seeded generator, so a plan can be made again from its seed. */
export const seededRandom = (seed: number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const pick = <T>(items: readonly T[], random: () => number) => items[Math.min(items.length - 1, Math.floor(random() * items.length))];

const round = (value: number) => Math.round(value * 1000) / 1000;

const shuffled = <T>(items: readonly T[], random: () => number) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const pausesIn = (clip: PlannerClip) =>
  [...clip.pauses].filter((t) => t > clip.usableStart - EPSILON && t < clip.usableEnd + EPSILON).sort((a, b) => a - b);

const usableLength = (clip: PlannerClip) => Math.max(0, clip.usableEnd - clip.usableStart);

/** Seconds a run of pieces lasts once crossfades overlap. */
export const planSeconds = (pieces: readonly BasePiece[]) =>
  round(pieces.reduce((sum, piece) => sum + (piece.to - piece.from) - (piece.join === "crossfade" ? TWIN_CROSSFADE_SECONDS : 0), 0));

/**
 * One continuous stretch long enough for the script. Prefers starting on a pause, where the person is
 * at rest; otherwise any start that leaves room.
 */
const singleStretch = (clips: readonly PlannerClip[], target: number, random: () => number): BasePlan | null => {
  const fitting = clips.filter((clip) => usableLength(clip) >= target - EPSILON);
  if (fitting.length === 0) return null;
  const clip = pick(fitting, random);
  const latest = clip.usableEnd - target;
  const starts = [clip.usableStart, ...pausesIn(clip)].filter((t) => t <= latest + EPSILON);
  const from = starts.length >= 2 ? pick(starts, random) : clip.usableStart + random() * Math.max(0, latest - clip.usableStart);
  const piece: BasePiece = { clipId: clip.id, from: round(from), to: round(from + target), reverse: false, join: "none" };
  return { pieces: [piece], seconds: planSeconds([piece]) };
};

/**
 * The forward stretches of the chain: one per clip that can be joined, each from a pause (or the
 * clip's start, for the first) to its last pause. The last one may stop anywhere.
 */
const forwardChain = (clips: readonly PlannerClip[], target: number, random: () => number) => {
  const pieces: BasePiece[] = [];
  for (const clip of shuffled(clips, random)) {
    const pauses = pausesIn(clip);
    const first = pieces.length === 0;
    const from = first ? clip.usableStart : pauses[0];
    if (from === undefined) continue;
    const join: BasePiece["join"] = first ? "none" : "crossfade";
    const needed = target - planSeconds(pieces) + (join === "crossfade" ? TWIN_CROSSFADE_SECONDS : 0);
    if (clip.usableEnd - from >= needed - EPSILON && needed >= MIN_PIECE) {
      pieces.push({ clipId: clip.id, from: round(from), to: round(from + needed), reverse: false, join });
      return { pieces, done: true };
    }
    const to = pauses.filter((t) => t >= from + MIN_PIECE).pop();
    if (to === undefined) continue;
    pieces.push({ clipId: clip.id, from: round(from), to: round(to), reverse: false, join });
  }
  return { pieces, done: false };
};

/**
 * Plans the base footage for a script `seconds` long. `seed` picks the clip and the start, so every
 * generation opens differently and a retried job plans the same footage.
 */
export const planBaseFootage = (input: { clips: readonly PlannerClip[]; seconds: number; seed: number }): BasePlan => {
  const clips = input.clips.filter((clip) => usableLength(clip) >= MIN_PIECE);
  if (clips.length === 0) throw new TwinPlanError("This character has no clips that passed the check.");
  const target = round(Math.max(MIN_PIECE, input.seconds) + BASE_PAD_SECONDS);
  const random = seededRandom(input.seed);

  const single = singleStretch(clips, target, random);
  if (single) return single;

  const chain = forwardChain(clips, target, random);
  if (chain.done) return { pieces: chain.pieces, seconds: planSeconds(chain.pieces) };
  if (chain.pieces.length === 0) {
    throw new TwinPlanError(
      "Your clips are too short for this script and have no still pauses to join them at. Add a longer clip, with a short pause between sentences.",
    );
  }

  // Ping-pong: back through the chain, then forward again, turning around on the pauses at its ends.
  // A stretch that began at the clip's start (not a pause) is shortened to begin at its first pause,
  // so every turn lands on a still moment.
  const turnable = chain.pieces.flatMap((piece) => {
    const clip = clips.find((item) => item.id === piece.clipId)!;
    const isPause = (t: number) => pausesIn(clip).some((pause) => Math.abs(pause - t) < 0.002);
    const from = isPause(piece.from) ? piece.from : pausesIn(clip).find((t) => t > piece.from && t <= piece.to - MIN_PIECE);
    return from === undefined ? [] : [{ ...piece, from }];
  });
  if (turnable.length === 0) {
    throw new TwinPlanError(
      "Your clips are too short for this script and don't pause long enough to turn around on. Add a longer clip, or one with a pause between sentences.",
    );
  }
  const pieces = [...chain.pieces];
  // A chain whose last stretch had to be trimmed to its pause, or that has one stretch, still turns on that pause.
  let backward = true;
  let guard = 0;
  while (planSeconds(pieces) < target - EPSILON) {
    if ((guard += 1) > 200) throw new TwinPlanError("This script is too long for the clips on this character.");
    const pass = backward ? [...turnable].reverse() : turnable;
    for (let index = 0; index < pass.length; index += 1) {
      const source = pass[index];
      const join: BasePiece["join"] = index === 0 ? "turn" : "crossfade";
      const needed = target - planSeconds(pieces) + (join === "crossfade" ? TWIN_CROSSFADE_SECONDS : 0);
      if (needed <= EPSILON) break;
      const length = source.to - source.from;
      if (length >= needed - EPSILON) {
        // The last stretch can stop anywhere: the video ends there.
        const piece = backward
          ? { ...source, from: round(source.to - needed), reverse: true, join }
          : { ...source, to: round(source.from + needed), reverse: false, join };
        pieces.push(piece);
        break;
      }
      pieces.push({ ...source, reverse: backward, join });
    }
    backward = !backward;
  }
  return { pieces, seconds: planSeconds(pieces) };
};

/** The times where pieces meet: the end of one, the start of the next, in clip time. For tests and logs. */
export const joinPoints = (pieces: readonly BasePiece[]) =>
  pieces.slice(1).map((piece, index) => {
    const before = pieces[index];
    return {
      join: piece.join,
      out: { clipId: before.clipId, t: before.reverse ? before.from : before.to },
      in: { clipId: piece.clipId, t: piece.reverse ? piece.to : piece.from },
    };
  });

export type TwinFormat = "9:16" | "1:1" | "16:9";
export type TwinTier = "low" | "pro" | "ultra";

/** Short side of the finished video: Low is 720p, Pro and Ultra 1080p. */
export const twinShortSide = (tier: TwinTier) => (tier === "low" ? 720 : TWIN_MIN_SHORT_SIDE);

/** Width and height of the finished video. */
export const twinOutputSize = (format: TwinFormat, tier: TwinTier) => {
  const short = twinShortSide(tier);
  const long = Math.round((short * 16) / 9 / 2) * 2;
  if (format === "9:16") return { width: short, height: long };
  if (format === "16:9") return { width: long, height: short };
  return { width: short, height: short };
};

const even = (value: number) => Math.max(2, Math.floor(value / 2) * 2);

/**
 * The largest crop of the clip in the video's shape, centred on the face across and with the face a
 * little above the middle, kept inside the frame.
 */
export const faceCrop = (width: number, height: number, format: TwinFormat, face: TwinFaceBox | null) => {
  const [aw, ah] = format === "9:16" ? [9, 16] : format === "16:9" ? [16, 9] : [1, 1];
  let w = width;
  let h = (width * ah) / aw;
  if (h > height) {
    h = height;
    w = (height * aw) / ah;
  }
  w = even(w);
  h = even(h);
  const cx = (face?.cx ?? 0.5) * width;
  const cy = (face?.cy ?? 0.4) * height;
  const offset = (value: number) => Math.max(0, Math.floor(value / 2) * 2);
  const x = offset(Math.min(width - w, Math.max(0, cx - w / 2)));
  const y = offset(Math.min(height - h, Math.max(0, cy - h * 0.42)));
  return { x, y, width: w, height: h };
};

/** Whether a clip this size can fill the format at the tier's resolution without being blown up much. */
export const clipFitsFormat = (width: number, height: number, format: TwinFormat, tier: TwinTier) => {
  const crop = faceCrop(width, height, format, null);
  return Math.min(crop.width, crop.height) >= twinShortSide(tier) * 0.95;
};
