/**
 * Turns what was measured in a clip into the Twin Video check: pass or reject, a score, and fixes
 * that name the moment. Pure, so every rule is tested without ffmpeg or OpenCV.
 */
import {
  TWIN_CHECK_VERSION,
  TWIN_EDGE_SECONDS,
  TWIN_MIN_FACE_RATIO,
  TWIN_MIN_SHORT_SIDE,
  clipTime,
  type TwinClipCheck,
  type TwinFaceBox,
  type TwinNote,
} from "./types";

/** One sampled frame from the face pass (lib/twin/face.py). */
export interface FaceFrame {
  t: number;
  faces: number;
  motion: number;
  /** x, y, w, h as fractions of the frame. */
  box?: [number, number, number, number];
  score?: number;
  /** Other faces at least a quarter the size of the main one. */
  others?: number;
  /** Mean brightness of the left and right halves of the face, 0 to 255. */
  light?: [number, number];
  /** How far the mouth area is from the clip's usual mouth. */
  mouthDiff?: number;
}

export interface ClipMeasurements {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  /** The transfer function when the clip is HDR (smpte2084 is PQ, arib-std-b67 is HLG), else null. */
  hdr: string | null;
  hasAudio: boolean;
  /** Seconds where the picture changes all at once. */
  cuts: number[];
  silences: { start: number; end: number }[];
  frames: FaceFrame[];
  embedding?: number[];
}

/** Shortest silence that counts as a pause between sentences. */
const MIN_PAUSE = 0.25;
/** A cut closer than this to either end is the camera starting or stopping, which the usable range skips anyway. */
const CUT_EDGE = TWIN_EDGE_SECONDS;
const SHORTEST_CLIP = 3;

const median = (values: readonly number[]) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Runs of frames that match, merged when they are closer than `gap` seconds, as [start, end] times. */
export const spansWhere = (frames: readonly FaceFrame[], test: (frame: FaceFrame) => boolean, step: number, gap = step * 1.5) => {
  const spans: [number, number][] = [];
  for (const frame of frames) {
    if (!test(frame)) continue;
    const last = spans[spans.length - 1];
    if (last && frame.t - last[1] <= gap) last[1] = frame.t;
    else spans.push([frame.t, frame.t]);
  }
  return spans.map(([start, end]) => [start, end + step] as [number, number]);
};

const spanText = ([start, end]: [number, number]) =>
  Math.floor(end) - Math.floor(start) >= 1 ? `${clipTime(start)}–${clipTime(end)}` : clipTime(start);

/** Up to three spans, as text, without saying the same second twice. */
const spansText = (spans: readonly [number, number][]) => [...new Set(spans.map(spanText))].slice(0, 3).join(", ");

/**
 * Jump cuts: the face moves a long way, or changes size a lot, between two samples a fifth of a
 * second apart. A jump cut on a plain background barely changes the picture, so the scene score misses it.
 */
export const faceJumps = (frames: readonly FaceFrame[]) => {
  const jumps: number[] = [];
  let previous: FaceFrame | undefined;
  for (const frame of frames) {
    if (frame.box && previous?.box && frame.t - previous.t < 0.45) {
      const [x, y, w, h] = frame.box;
      const [px, py, pw, ph] = previous.box;
      const shift = Math.hypot(x + w / 2 - (px + pw / 2), y + h / 2 - (py + ph / 2));
      const size = Math.max(w, pw) / Math.max(0.001, Math.min(w, pw));
      if (shift > 0.15 || size > 1.5) jumps.push(frame.t);
    }
    if (frame.box) previous = frame;
  }
  return jumps;
};

/** Cut times from both detectors, one per second. */
export const mergeCuts = (times: readonly number[]) =>
  [...times].sort((a, b) => a - b).filter((t, index, sorted) => index === 0 || t - sorted[index - 1] >= 1);

/** The frame sampled nearest to this time. */
const frameAt = (frames: readonly FaceFrame[], t: number) => {
  let best: FaceFrame | undefined;
  for (const frame of frames) if (!best || Math.abs(frame.t - t) < Math.abs(best.t - t)) best = frame;
  return best;
};

/**
 * Pauses between sentences where the person is also still: the midpoint of each silence, when the
 * picture moves no more than usual there and the face is in view. A gesture can carry on through a
 * silence, so the motion matters as much as the sound.
 */
export const stillPauses = (
  silences: readonly { start: number; end: number }[],
  frames: readonly FaceFrame[],
  usableStart: number,
  usableEnd: number,
) => {
  const motions = frames.map((frame) => frame.motion).filter((value) => value > 0);
  const usual = median(motions);
  const limit = Math.max(usual * 1.3, 0.6);
  const pauses: number[] = [];
  for (const silence of silences) {
    if (silence.end - silence.start < MIN_PAUSE) continue;
    const t = (silence.start + silence.end) / 2;
    if (t < usableStart + 0.2 || t > usableEnd - 0.2) continue;
    if (frames.length > 0) {
      const frame = frameAt(frames, t);
      if (!frame || frame.faces === 0 || frame.motion > limit) continue;
    }
    pauses.push(Math.round(t * 1000) / 1000);
  }
  return pauses;
};

const medianBox = (frames: readonly FaceFrame[]): TwinFaceBox | null => {
  const boxes = frames.flatMap((frame) => (frame.box ? [frame.box] : []));
  if (boxes.length === 0) return null;
  const round = (value: number) => Math.round(value * 10_000) / 10_000;
  return {
    cx: round(median(boxes.map(([x, , w]) => x + w / 2))),
    cy: round(median(boxes.map(([, y, , h]) => y + h / 2))),
    w: round(median(boxes.map(([, , w]) => w))),
    h: round(median(boxes.map(([, , , h]) => h))),
  };
};

const HDR_NAMES: Record<string, string> = { smpte2084: "HDR (PQ / Dolby Vision or HDR10)", "arib-std-b67": "HDR (HLG)" };

/** The check for one clip. The embedding rides along for face matching and is never shown. */
export const judgeClip = (measured: ClipMeasurements, now = new Date()): TwinClipCheck & { embedding?: number[] } => {
  const problems: TwinNote[] = [];
  const fixes: TwinNote[] = [];
  let penalty = 0;
  const duration = measured.durationSec;
  const usableStart = Math.min(TWIN_EDGE_SECONDS, duration / 2);
  const usableEnd = Math.max(usableStart, duration - TWIN_EDGE_SECONDS);
  const frames = measured.frames;
  const step = frames.length > 1 ? frames[1].t - frames[0].t : 0.2;
  const inUse = frames.filter((frame) => frame.t >= usableStart && frame.t <= usableEnd);

  if (measured.hdr) {
    problems.push({
      message: `This clip is ${HDR_NAMES[measured.hdr] ?? "HDR"}. Twin Video needs SDR video so your skin tones come out right. On an iPhone, turn off Settings › Camera › Formats › HDR Video, or export the clip as SDR, then add it again.`,
    });
  }
  const shortSide = Math.min(measured.width, measured.height);
  if (shortSide < TWIN_MIN_SHORT_SIDE) {
    problems.push({
      message: `This clip is ${measured.width}×${measured.height}. Twin Video needs at least 1080p, 1080 pixels on the short side. Record in 1080p or 4K.`,
    });
  }
  if (duration < SHORTEST_CLIP) problems.push({ message: `This clip is under ${SHORTEST_CLIP} seconds. Record at least 5 seconds of you talking.` });

  const cuts = mergeCuts([...measured.cuts, ...faceJumps(frames)]).filter((t) => t > CUT_EDGE && t < duration - CUT_EDGE);
  for (const t of cuts.slice(0, 3)) problems.push({ at: t, message: `There's a cut at ${clipTime(t)}. Use one continuous take, with no edits.` });

  const faceFrames = inUse.filter((frame) => frame.faces > 0);
  const faceRatio = inUse.length ? faceFrames.length / inUse.length : 0;
  if (inUse.length === 0 || faceRatio < TWIN_MIN_FACE_RATIO) {
    const missing = spansWhere(inUse, (frame) => frame.faces === 0, step, 1);
    const where = spansText(missing);
    problems.push({
      at: missing[0]?.[0],
      message: `Your face is visible in ${Math.round(faceRatio * 100)}% of the clip. It must be visible in at least ${Math.round(TWIN_MIN_FACE_RATIO * 100)}%.${where ? ` It can't be seen at ${where}.` : ""} Face the camera the whole time.`,
    });
  }
  const crowded = spansWhere(inUse, (frame) => (frame.others ?? 0) > 0, step);
  const crowdedSeconds = crowded.reduce((sum, [start, end]) => sum + end - start, 0);
  if (crowdedSeconds > Math.max(0.4, duration * 0.02)) {
    problems.push({ at: crowded[0][0], message: `Someone else is in the frame at ${spanText(crowded[0])}. Record with only you in the shot.` });
  }

  if (!measured.hasAudio) {
    fixes.push({ message: "This clip has no sound, so the pauses between your sentences can't be found. Long videos can't join it to other clips. Record with sound." });
    penalty += 10;
  }
  if (measured.fps > 0 && measured.fps < 23.5) {
    fixes.push({ message: `This clip is ${Math.round(measured.fps)} frames a second. Record at 24, 25 or 30 for smoother lips.` });
    penalty += 10;
  }

  // A hand, a mic or a cup in front of the mouth: the mouth area looks unlike itself for a moment.
  const diffs = faceFrames.flatMap((frame) => (typeof frame.mouthDiff === "number" ? [frame.mouthDiff] : []));
  const usualDiff = median(diffs);
  const covered = spansWhere(faceFrames, (frame) => (frame.mouthDiff ?? 0) > Math.max(28, usualDiff * 3), step).filter(
    ([start, end]) => end - start >= 0.4,
  );
  for (const span of covered.slice(0, 3)) {
    fixes.push({ at: span[0], message: `Something covers your mouth at ${spanText(span)}, maybe a hand or a mic. Keep your mouth clear so the lips can be matched.` });
    penalty += 10;
  }
  // Frames where the face drops out briefly, within the allowed 5%.
  if (faceRatio >= TWIN_MIN_FACE_RATIO && faceRatio < 1) {
    const missing = spansWhere(inUse, (frame) => frame.faces === 0, step, 1);
    if (missing.length > 0) {
      fixes.push({ at: missing[0][0], message: `Your face turns away or is hidden at ${spanText(missing[0])}. Keep facing the camera.` });
      penalty += 5;
    }
  }

  const light = faceFrames.flatMap((frame) => (frame.light ? [frame.light] : []));
  if (light.length > 0) {
    const balance = median(light.map(([left, right]) => Math.min(left, right) / Math.max(1, Math.max(left, right))));
    const level = median(light.map(([left, right]) => (left + right) / 2));
    if (balance < 0.6) {
      fixes.push({ message: "Side lighting: one side of your face is much darker than the other. Face a window or put a lamp in front of you." });
      penalty += 15;
    }
    if (level < 70) {
      fixes.push({ message: "Your face is dark. Add light in front of you." });
      penalty += 10;
    } else if (level > 215) {
      fixes.push({ message: "Your face is too bright. Move away from the light or lower the exposure." });
      penalty += 10;
    }
  }

  const face = medianBox(faceFrames);
  if (face && face.w < 0.18) {
    fixes.push({ message: "You're far from the camera. Frame your head and shoulders so your face fills more of the shot." });
    penalty += 10;
  }
  const edge = spansWhere(
    faceFrames,
    (frame) => Boolean(frame.box && (frame.box[0] < 0.01 || frame.box[1] < 0.01 || frame.box[0] + frame.box[2] > 0.99 || frame.box[1] + frame.box[3] > 0.99)),
    step,
  );
  if (edge.length > 0) {
    fixes.push({ at: edge[0][0], message: `Your head leaves the frame at ${spanText(edge[0])}. Stay centred.` });
    penalty += 5;
  }

  const pauses = measured.hasAudio ? stillPauses(measured.silences, frames, usableStart, usableEnd) : [];
  if (measured.hasAudio && pauses.length < 2 && duration >= 8) {
    fixes.push({ message: "There are few still pauses between your sentences, so long videos will reuse more of this clip. Pause for a beat between sentences, hands still." });
    penalty += 5;
  }

  const rejected = problems.length > 0;
  const score = Math.max(0, Math.min(rejected ? 40 : 100, 100 - penalty - problems.length * 25));
  return {
    version: TWIN_CHECK_VERSION,
    status: rejected ? "rejected" : "passed",
    score,
    problems,
    fixes,
    width: measured.width,
    height: measured.height,
    fps: Math.round(measured.fps * 100) / 100,
    durationSec: Math.round(duration * 1000) / 1000,
    usableStart,
    usableEnd: Math.round(usableEnd * 1000) / 1000,
    pauses,
    faceRatio: Math.round(faceRatio * 1000) / 1000,
    face,
    checkedAt: now.toISOString(),
    ...(measured.embedding ? { embedding: measured.embedding } : {}),
  };
};

/** Cosine similarity of two normalized embeddings. */
export const faceSimilarity = (a: readonly number[] | undefined, b: readonly number[] | undefined) => {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

/** Silences from ffmpeg's silencedetect log. A silence still open at the end runs to the end. */
export const parseSilences = (log: string, durationSec: number) => {
  const silences: { start: number; end: number }[] = [];
  let open: number | null = null;
  for (const line of log.split("\n")) {
    const start = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (start) open = Math.max(0, Number(start[1]));
    const end = /silence_end:\s*([\d.]+)/.exec(line);
    if (end && open !== null) {
      silences.push({ start: open, end: Number(end[1]) });
      open = null;
    }
  }
  if (open !== null && durationSec > open) silences.push({ start: open, end: durationSec });
  return silences;
};

/** Times from a showinfo log after a scene-change select. */
export const parseSceneTimes = (log: string) =>
  [...log.matchAll(/pts_time:\s*([\d.]+)/g)].map((match) => Number(match[1])).filter(Number.isFinite);

/** The mean volume volumedetect prints, in dB. */
export const parseMeanVolume = (log: string) => {
  const match = /mean_volume:\s*(-?[\d.]+) dB/.exec(log);
  return match ? Number(match[1]) : null;
};

/** The silence threshold for a clip: well under its average loudness, so room tone counts as quiet. */
export const silenceThreshold = (meanVolume: number | null) =>
  Math.round(Math.min(-28, Math.max(-55, (meanVolume ?? -30) - 10)));
