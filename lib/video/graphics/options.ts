/**
 * Motion Graphics made from a voice: the script is recorded first (uploaded, or read by a voice),
 * every word is timed, and Claude Opus 5.6 designs what is on screen while each word is said.
 */

/** Where the graphics come from. `brief` is the older flow, where the model writes the whole video. */
export const GRAPHICS_SOURCES = ["script", "recording", "brief"] as const;
export type GraphicsSource = (typeof GRAPHICS_SOURCES)[number];

export const isGraphicsSource = (value: unknown): value is GraphicsSource =>
  typeof value === "string" && (GRAPHICS_SOURCES as readonly string[]).includes(value);

/** True when a voice is recorded first and the graphics follow its words. */
export const isVoicedGraphics = (source: GraphicsSource | "" | null | undefined): source is "script" | "recording" =>
  source === "script" || source === "recording";

/** Designs the graphics, and is stored as the job's model. */
export const GRAPHICS_MODEL = "anthropic/claude-opus-5.6";

/** A stored job says which flow made it through its model. */
export const isVoicedGraphicsJob = (job: { mode?: string | null; model?: string | null }) =>
  job.mode === "motion-graphics" && job.model === GRAPHICS_MODEL;

/** Stands in for the prompt of a recording sent with no notes. It never reaches the designer. */
export const RECORDING_PROMPT = "Motion graphics for this recording.";

export const MAX_GRAPHICS_SECONDS = 120;
export const MIN_GRAPHICS_SECONDS = 2;

const GRAPHICS_BASE_CREDITS = 40;
const GRAPHICS_CREDITS_PER_HALF_MINUTE = 10;

/** The design, the voice and the render. A longer voice needs more scenes designed. */
export const voicedGraphicsCredits = (seconds: number) =>
  GRAPHICS_BASE_CREDITS + GRAPHICS_CREDITS_PER_HALF_MINUTE * Math.max(1, Math.ceil(Math.max(0, seconds) / 30));

/**
 * Where a request's graphics come from. A request that doesn't say keeps the older flow, unless it
 * brings a recording, which that flow has no use for.
 */
export const graphicsSourceFor = (requested: unknown, hasRecording: boolean): GraphicsSource =>
  isGraphicsSource(requested) ? requested : hasRecording ? "recording" : "brief";
