/** Finds the tempo and the beats of a piece of music from its samples. Works on rhythm you can hear in the volume, such as drums. */

export interface BeatReading {
  bpm: number;
  /** When the first beat falls, in seconds of the file. */
  firstBeatSec: number;
  /** 0 to 1. Below about 0.25 there is no steady beat to cut to. */
  confidence: number;
}

const HOP = 128;
const SLOWEST = 70;
const FASTEST = 180;
/** How much louder a beat has to be than what is around it, on the log scale used here. */
const CLEAR_HIT = 0.3;

/** How much louder each short step is than the one before, in the whole sound and in its bass. */
const onsets = (samples: Float32Array): Float32Array => {
  const steps = Math.floor(samples.length / HOP);
  const rises = new Float32Array(steps);
  let low = 0;
  let lastAll = 0;
  let lastLow = 0;
  for (let step = 0; step < steps; step += 1) {
    let all = 0;
    let bass = 0;
    for (let index = step * HOP; index < (step + 1) * HOP; index += 1) {
      const value = samples[index]!;
      low += 0.08 * (value - low);
      all += value * value;
      bass += low * low;
    }
    const loud = Math.log1p(1000 * Math.sqrt(all / HOP));
    const deep = Math.log1p(1000 * Math.sqrt(bass / HOP));
    rises[step] = Math.max(0, loud - lastAll) + 1.5 * Math.max(0, deep - lastLow);
    lastAll = loud;
    lastLow = deep;
  }
  // Against the average around it, so a loud chorus doesn't drown a quiet verse.
  const around = 86;
  const level = new Float32Array(steps);
  let sum = 0;
  for (let step = 0; step < steps; step += 1) {
    sum += rises[step]!;
    if (step >= around) sum -= rises[step - around]!;
    level[step] = Math.max(0, rises[step]! - sum / Math.min(step + 1, around));
  }
  return level;
};

const at = (values: Float32Array, place: number) => {
  const index = Math.floor(place);
  const part = place - index;
  return (values[index] ?? 0) * (1 - part) + (values[index + 1] ?? 0) * part;
};

/** Mono samples at this rate. Null for a sound that is too short or silent. */
export const findBeats = (samples: Float32Array, sampleRate: number): BeatReading | null => {
  const rises = onsets(samples);
  const perSecond = sampleRate / HOP;
  if (rises.length < perSecond * 4) return null;
  const energy = rises.reduce((total, value) => total + value * value, 0);
  // A held note or plain speech noise has no real hits, and a pattern found in its tiny changes means nothing.
  const hits = [...rises].sort((a, b) => b - a)[Math.floor(rises.length * 0.01)] ?? 0;
  if (energy < 1e-6 || hits < CLEAR_HIT) return null;

  const likeness = (lag: number) => {
    let total = 0;
    for (let step = 0; step + lag + 1 < rises.length; step += 1) total += rises[step]! * at(rises, step + lag);
    return total / energy;
  };
  let best = { bpm: 0, score: -1, raw: 0 };
  for (let bpm = SLOWEST; bpm <= FASTEST; bpm += 0.5) {
    const lag = (60 / bpm) * perSecond;
    const raw = likeness(lag);
    // Twice as far has to match too, and people tap nearer 120 than at the ends.
    const score = (raw + 0.5 * likeness(lag * 2) + 0.25 * likeness(lag * 4)) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2);
    if (score > best.score) best = { bpm, score, raw };
  }

  /** How hard the beats of this grid hit, and where the best grid starts. */
  const grid = (bpm: number) => {
    const step = (60 / bpm) * perSecond;
    let top = { start: 0, hit: -1 };
    for (let start = 0; start < step; start += 1) {
      let total = 0;
      let count = 0;
      for (let place = start; place < rises.length - 1; place += step) {
        total += at(rises, place);
        count += 1;
      }
      if (count && total / count > top.hit) top = { start, hit: total / count };
    }
    return top;
  };
  // A small error in tempo adds up over a song, so it is settled by the grid that hits hardest.
  let settled = { bpm: best.bpm, ...grid(best.bpm) };
  for (let bpm = best.bpm - 1; bpm <= best.bpm + 1; bpm += 0.05) {
    const tried = grid(bpm);
    if (tried.hit > settled.hit) settled = { bpm, ...tried };
  }
  return {
    bpm: Math.round(settled.bpm * 100) / 100,
    firstBeatSec: Math.round((settled.start / perSecond) * 1000) / 1000,
    confidence: Math.round(Math.min(1, Math.max(0, best.raw)) * 100) / 100,
  };
};
