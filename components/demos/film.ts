import type { ReactNode } from "react";
import type { BlendMode, Effects, Finish, Transition } from "@/lib/editor/schema";
import type { SceneId } from "./scenes";

/** Where the camera points: the middle of the view, in the scene's 160 by 90, and how close it is. */
export interface Framing {
  x: number;
  y: number;
  scale: number;
}

/** The color of a clip on the small timeline. */
export type Tone = "a" | "b" | "c" | "d" | "plain";

export interface Shot {
  scene: SceneId | ((local: number) => SceneId);
  from: number;
  to: number;
  label: string;
  tone: Tone;
  /** Which moment of the scene shows, `local` seconds into the shot. The same moment when left out. */
  at?: (local: number) => number;
  frame?: Framing | ((local: number) => Framing);
  effects?: Effects | ((local: number) => Effects | undefined);
  in?: Transition;
  out?: Transition;
  /** The part of the picture it fills, in percent. */
  region?: { x: number; y: number; w: number; h: number; radius?: number };
  blend?: BlendMode;
  opacity?: number | ((local: number) => number);
  /** Row on the small timeline, counted up from the main one. */
  lane?: number;
}

export interface Sound {
  from: number;
  to: number;
  label: string;
  tone: Tone;
  /** Volume points: seconds, and how loud from 0 to 1. Straight lines between them. */
  levels?: readonly (readonly [number, number])[];
  /** Row under the picture, counted down. */
  lane?: number;
  /** Seconds where it peaks, drawn as tall bars. */
  hits?: readonly number[];
}

export interface Block {
  id: string;
  scene: SceneId;
  tone: Tone;
  from: number;
  to: number;
  /** Where in its footage it starts. */
  start: number;
}

/** A trim: the same clips before and after, with the two frames on either side of a cut above them. */
export interface Trim {
  before: readonly Block[];
  after: readonly Block[];
  /** The clip whose last frame shows, beside the frame that follows it. The first clip when left out. */
  watch?: string;
}

export interface Film {
  /** What it does, in one sentence. Also what a screen reader hears. */
  says: string;
  seconds: number;
  /** The moment that stands for it when it isn't playing. */
  poster: number;
  /** Its light flickers fast, so at a large size it never starts by itself. */
  flickers?: boolean;
  /** Moments shown side by side instead, for a cut that one picture can't explain. */
  panes?: readonly number[];
  shots: readonly Shot[];
  sounds?: readonly Sound[];
  words?: readonly { from: number; to: number; label: string }[];
  /** What to notice, and from when. */
  notes?: readonly (readonly [number, string])[];
  /** Plays a second time with this part slowed down. */
  slow?: readonly [number, number];
  finish?: Finish;
  /** Drawn over the picture, in the scenes' 160 by 90. */
  over?: (t: number) => ReactNode;
  trim?: Trim;
}

export const SLOW_RATE = 0.3;
export const TRIM_MOVES = [1.3, 2.3] as const;

/** How long one round takes to watch. */
export const roundOf = (film: Film) => (film.slow ? film.seconds * 2 + (film.slow[1] - film.slow[0]) * (1 / SLOW_RATE - 1) : film.seconds);

/** Which moment of the film shows `watched` seconds into a round. */
export const momentOf = (film: Film, watched: number): { t: number; slowed: boolean } => {
  const at = watched % roundOf(film);
  if (!film.slow || at < film.seconds) return { t: at, slowed: false };
  const [from, to] = film.slow;
  const again = at - film.seconds;
  const long = (to - from) / SLOW_RATE;
  if (again < from) return { t: again, slowed: false };
  if (again < from + long) return { t: from + (again - from) * SLOW_RATE, slowed: true };
  return { t: again - long + (to - from), slowed: false };
};

export const levelOf = (sound: Sound, t: number) => {
  const levels = sound.levels;
  if (!levels?.length) return 1;
  const next = levels.findIndex(([at]) => at > t);
  if (next === 0) return levels[0]![1];
  if (next < 0) return levels.at(-1)![1];
  const [fromAt, from] = levels[next - 1]!;
  const [toAt, to] = levels[next]!;
  return from + ((to - from) * (t - fromAt)) / (toAt - fromAt);
};

export const noteAt = (film: Film, t: number) => film.notes?.findLast(([at]) => at <= t)?.[1] ?? film.says;
