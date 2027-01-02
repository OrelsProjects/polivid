/** Demos for the choices in the editor: every transition, look, movement and so on. */
import { ease } from "@/lib/editor/animate";
import { LETTERBOXES } from "@/lib/editor/arrange";
import { LOOKS } from "@/lib/editor/effects";
import { BLEND_MODES, LOOK_IDS, MOVEMENTS, TRANSITION_TYPES, type BlendMode, type Direction, type ImageMotionKind, type KeyColor, type LookId, type Movement, type Transition, type TransitionType } from "@/lib/editor/schema";
import { TRANSITIONS } from "@/lib/editor/transitions";
import { FPS } from "@/lib/video/schema";
import { cameraArrows } from "../camera-arrows";
import type { Film, Framing, Shot } from "../film";

export const MIDDLE: Framing = { x: 80, y: 45, scale: 1 };

export const TRANSITION_SAYS: Record<TransitionType, string> = {
  fade: "The first shot melts into the next. Says that time has passed.",
  slide: "Both shots drift sideways, one out and one in.",
  wipe: "A straight edge crosses the frame and uncovers the next shot.",
  zoom: "The picture grows and fades, and the next shot settles in.",
  push: "The next shot shoves this one off the screen.",
  cover: "The next shot slides in over this one, which stays still.",
  whip: "A fast, blurred swing of the camera lands on the next shot.",
  blur: "This shot goes out of focus, and the next comes into focus.",
  "soft-wipe": "A wipe with a wide, soft edge.",
  iris: "The next shot opens out of a growing circle.",
  clock: "The edge sweeps round like the hand of a clock.",
  split: "The next shot opens from the middle, like doors.",
  spin: "Both shots turn through the cut.",
  "cross-zoom": "The picture rushes in, and the next shot carries on the move.",
  glitch: "The picture tears and its colors jump for a moment.",
  "dip-black": "Down to black, then up into the next shot. Ends a chapter.",
  "dip-white": "Bleaches to white, then up into the next shot. Memory, or a dream.",
  flash: "A burst of white right on the cut. Use it on a hit.",
  "light-leak": "A warm flare washes over the cut.",
};

const CUT = 1.5;
const transitionOf = (type: TransitionType, seconds: number, direction?: Direction): Transition => ({ type, durationInFrames: Math.max(1, Math.round(seconds * FPS)), ...(direction ? { direction } : {}) });

/** Two shots joined the way the editor joins them: overlapping, or each with its own half beside the cut. */
export const joined = (type: TransitionType, options: { direction?: Direction; seconds?: number; first?: Partial<Shot>; second?: Partial<Shot>; says?: string } = {}): Film => {
  const info = TRANSITIONS[type];
  const length = options.seconds ?? info.seconds;
  const half = length / 2;
  const overlaps = info.joins === "overlap";
  // A flash hits on the cut and dies away after it.
  const sides = type === "flash" ? { out: 0, in: length } : { out: half, in: half };
  const made = (seconds: number) => transitionOf(type, seconds, options.direction);
  const from = overlaps ? CUT - half : CUT - sides.out;
  const to = overlaps ? CUT + half : CUT + sides.in;
  return {
    says: options.says ?? TRANSITION_SAYS[type],
    seconds: 3,
    poster: type === "flash" ? CUT + 0.05 : type.startsWith("dip") ? CUT - half * 0.4 : CUT + half * (overlaps ? 0.1 : 0.4),
    shots: [
      { scene: "dusk", from: 0, to: overlaps ? to : CUT, label: "A", tone: "a", ...(overlaps ? (info.outgoing ? { out: made(length) } : {}) : sides.out ? { out: made(sides.out) } : {}), ...options.first },
      { scene: "city", from: overlaps ? from : CUT, to: 3, label: "B", tone: "b", in: made(overlaps ? length : sides.in), ...options.second },
    ],
    slow: [Math.max(0, from - 0.05), to + 0.05],
  };
};

const LOOK_SAYS: Record<LookId, string> = {
  vivid: "Stronger color and contrast.",
  warm: "A golden tint. Friendly.",
  cool: "A blue tint. Calm or cold.",
  vintage: "Yellowed, like an old photo.",
  faded: "Washed out and soft.",
  dreamy: "Bright, soft and a little blurred.",
  bw: "Plain black and white.",
  noir: "Black and white with hard shadows.",
  cinematic: "Teal shadows and orange light, as in many films.",
  film: "The gentle fade of a film print.",
  bleach: "Little color, hard contrast. Gritty.",
  golden: "Low evening sun.",
  night: "Makes a daytime shot pass for night.",
  pastel: "Pale, gentle colors.",
  sickly: "Greenish and uneasy.",
  sepia: "Brown, like an antique photo.",
};

const lookFilm = (look: LookId): Film => ({
  says: LOOK_SAYS[look],
  seconds: 3.2,
  poster: 2.2,
  shots: [
    { scene: "two", from: 0, to: 3.2, label: LOOKS[look].name, tone: "plain", frame: { x: 80, y: 50, scale: 1.25 } },
    { scene: "two", from: 1.1, to: 3.2, at: (local) => local + 1.1, label: "", tone: "plain", frame: { x: 80, y: 50, scale: 1.25 }, effects: { look }, in: transitionOf("wipe", 0.5) },
  ],
});

const MOVEMENT_SAYS: Record<Movement, string> = {
  shake: "Hard, fast shaking. For a hit or an explosion.",
  pulse: "Swells on every beat, like a heart.",
  flicker: "Unsteady light, like old film or a bad lamp.",
  glitch: "Short bursts of torn picture and wrong color.",
  handheld: "A slow drift, as if someone held the camera.",
  strobe: "Hard flashes of light, about two and a half a second.",
};

const ZOOMED = 1.28;
const CAMERA: Record<ImageMotionKind, { says: string; frame: (share: number) => Framing }> = {
  "zoom-in": { says: "Creeps closer. Attention builds.", frame: (share) => ({ x: 80, y: 50, scale: 1 + 0.45 * share }) },
  "zoom-out": { says: "Backs away. Shows more, or leaves someone alone.", frame: (share) => ({ x: 80, y: 50, scale: 1.45 - 0.45 * share }) },
  "pan-left": { says: "The view travels left.", frame: (share) => ({ x: 97.5 - 35 * share, y: 45, scale: ZOOMED }) },
  "pan-right": { says: "The view travels right.", frame: (share) => ({ x: 62.5 + 35 * share, y: 45, scale: ZOOMED }) },
  "pan-up": { says: "The view travels up.", frame: (share) => ({ x: 80, y: 54.8 - 19.6 * share, scale: ZOOMED }) },
  "pan-down": { says: "The view travels down.", frame: (share) => ({ x: 80, y: 35.2 + 19.6 * share, scale: ZOOMED }) },
};

const BLEND_SAYS: Record<BlendMode, string> = {
  screen: "Drops the black, keeps the light. For fire, sparks and light leaks.",
  multiply: "Drops the white, keeps the dark. For ink and paper.",
  overlay: "More contrast and color from both pictures.",
  "soft-light": "A gentle overlay.",
  lighten: "Keeps whichever picture is brighter.",
  darken: "Keeps whichever picture is darker.",
  add: "Adds the two lights together. Glows hard.",
  difference: "Shows where the two differ. Strange, inverted colors.",
};

const KEY_SAYS: Record<KeyColor, string> = {
  green: "Takes out a green screen, so the picture below shows.",
  blue: "Takes out a blue screen, so the picture below shows.",
};

export const PLAIN_SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4] as const;
const SPEED_SAYS = (speed: number) =>
  speed === 1 ? "As it was filmed." : speed < 1 ? `Slowed down. The clip gets ${Number((1 / speed).toFixed(2))} times as long.` : `Sped up. The clip gets ${Number(speed.toFixed(2))} times as short.`;

const speedFilm = (says: string, at: (local: number) => number, seconds = 2.4): Film => ({
  says,
  seconds,
  poster: 0.5,
  shots: [{ scene: "jump", from: 0, to: seconds, label: "", tone: "a", at }],
});

/** Footage shown while the speed slides from one to another over `length` seconds. */
const ramp = (from: number, to: number, length: number) => (local: number) => from * local + ((to - from) * local * local) / (2 * length);

const from = <K extends string>(keys: readonly K[], prefix: string, make: (key: K) => Film) => Object.fromEntries(keys.map((key) => [`${prefix}-${key}`, make(key)])) as Record<string, Film>;

export const OPTION_FILMS: Record<string, Film> = {
  ...from(TRANSITION_TYPES, "transition", (type) => joined(type)),
  ...from(LOOK_IDS, "look", lookFilm),
  ...from(MOVEMENTS, "movement", (movement) => ({
    says: MOVEMENT_SAYS[movement],
    seconds: 4,
    poster: movement === "glitch" ? 0.9 : movement === "strobe" ? 0.02 : 1,
    shots: [{ scene: "host", from: 0, to: 4, label: "", tone: "a", effects: { movement } }],
  })),
  ...from(Object.keys(CAMERA) as ImageMotionKind[], "camera", (kind) => ({
    says: CAMERA[kind].says,
    seconds: 3,
    poster: 1.5,
    over: cameraArrows(kind),
    shots: [{ scene: "forest", from: 0, to: 3, label: "", tone: "c", frame: (local) => CAMERA[kind].frame(ease("linear", local / 3)) }],
  })),
  ...from(BLEND_MODES, "blend", (blend) => ({
    says: BLEND_SAYS[blend],
    seconds: 3,
    poster: 2,
    shots: [
      { scene: "city", from: 0, to: 3, label: "Below", tone: "b" },
      { scene: blend === "multiply" || blend === "darken" ? "record" : "sparks", from: 0.8, to: 3, label: "On top", tone: "a", lane: 1, blend },
    ],
  })),
  ...from(["green", "blue"] as const, "key", (key) => ({
    says: KEY_SAYS[key],
    seconds: 3,
    poster: 2,
    shots: [
      { scene: "forest", from: 0, to: 3, label: "Below", tone: "c" },
      { scene: key, from: 0, to: 3, label: "On top", tone: "a", lane: 1, effects: (local) => (local > 1.1 ? { key, keyStrength: 50 } : undefined) },
    ],
  })),
  ...from(PLAIN_SPEEDS.map(String), "speed", (speed) => speedFilm(SPEED_SAYS(Number(speed)), (local) => (local * Number(speed)) % 2.1)),
  "speed-slow-down": speedFilm("Starts fast and ends slow, inside one shot.", ramp(2, 0.5, 1.7), 1.7),
  "speed-speed-up": speedFilm("Starts slow and ends fast, inside one shot.", ramp(0.5, 2, 1.7), 1.7),
  "speed-reverse": speedFilm("Plays from the end to the beginning.", (local) => Math.max(0, 2.1 - local)),
  "speed-freeze": speedFilm("Stops on one frame and holds it.", (local) => (local < 0.9 ? local : local < 1.9 ? 0.9 : local - 1), 3),
  ...from(Object.keys(LETTERBOXES) as (keyof typeof LETTERBOXES)[], "bars", (name) => ({
    says: LETTERBOXES[name] > 16 / 9 ? "A wide film shape. Black bars cover the rest." : LETTERBOXES[name] > 1 ? "Close to an old cinema or TV screen. Black bars cover the rest." : "A narrower shape. Black bars cover the rest.",
    seconds: 3,
    poster: 1,
    finish: { letterbox: LETTERBOXES[name] },
    shots: [{ scene: "dusk", from: 0, to: 3, label: "", tone: "a" }],
  })),
};
