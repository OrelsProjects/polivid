import { GraphicSchema } from "@/lib/video/graphics/graphic";
import { SketchSchema } from "@/lib/video/layout/sketch";
import { z } from "zod";
import {
  FactSchema,
  FPS,
  SceneSchema,
  SourcedQuoteSchema,
  VIDEO_FORMATS,
  type VideoFormat,
} from "@/lib/video/schema";

export const ASSET_KINDS = ["video", "image", "audio"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const TRACK_KINDS = ["visual", "text", "audio"] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];

export const ITEM_KINDS = ["video", "image", "scene", "text", "audio"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const TRANSITION_TYPES = [
  "fade",
  "slide",
  "wipe",
  "zoom",
  "push",
  "cover",
  "whip",
  "blur",
  "soft-wipe",
  "iris",
  "clock",
  "split",
  "spin",
  "cross-zoom",
  "glitch",
  "dip-black",
  "dip-white",
  "flash",
  "light-leak",
] as const;
export type TransitionType = (typeof TRANSITION_TYPES)[number];

export const DIRECTIONS = ["left", "right", "up", "down"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** How a move starts and stops. `hold` keeps the last value and then jumps, which is a cut-in. */
export const EASINGS = ["linear", "ease-in", "ease-out", "ease-in-out", "snap", "overshoot", "hold"] as const;
export type EasingId = (typeof EASINGS)[number];

/** How a layer's colors mix with what is under it. */
export const BLEND_MODES = ["screen", "multiply", "overlay", "soft-light", "lighten", "darken", "add", "difference"] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

export const FIT_MODES = ["cover", "contain"] as const;
export type FitMode = (typeof FIT_MODES)[number];

export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export const TEXT_ANIMATIONS = ["none", "fade", "slide", "pop", "rise", "zoom", "blur", "reveal", "typewriter", "tracking"] as const;
export type TextAnimationType = (typeof TEXT_ANIMATIONS)[number];

export const AssetSourceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("upload"), key: z.string().min(1) }),
  z.object({
    type: z.literal("video"),
    videoId: z.string().min(1),
    /** `source` is the filmed clip before a voice was added. Omitted means the finished file. */
    layer: z.literal("source").optional(),
  }),
  z.object({ type: z.literal("voice"), videoId: z.string().min(1) }),
  z.object({ type: z.literal("production"), assetId: z.string().min(1) }),
  z.object({ type: z.literal("song"), songId: z.string().min(1) }),
  /** A clip that ships with the app, such as a background loop. */
  z.object({ type: z.literal("library"), id: z.string().min(1).max(60) }),
]);
export type AssetSource = z.infer<typeof AssetSourceSchema>;

export const AssetSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(ASSET_KINDS),
  source: AssetSourceSchema,
  name: z.string(),
  durationInFrames: z.number().int().positive().nullable(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});
export type Asset = z.infer<typeof AssetSchema>;

/**
 * Where a picture or clip sits, as a box in percent of the frame: x and y are its top-left corner.
 * The media covers that box and is clipped to it. Unset means the whole frame.
 */
export const RegionSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  w: z.number().min(1).max(100),
  h: z.number().min(1).max(100),
});
export type Region = z.infer<typeof RegionSchema>;

/** The point of a picture or clip that stays in view when it is cropped, and that a zoom moves toward. Percent of the media. */
export const FocusSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
});
export type Focus = z.infer<typeof FocusSchema>;

/**
 * The part of a picture or clip that is used, as a box in percent of the media: x and y are its
 * top-left corner. What's left outside is cut off, and the box is then fitted to the frame. Unset is all of it.
 */
export const CropSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  w: z.number().min(1).max(100),
  h: z.number().min(1).max(100),
});
export type Crop = z.infer<typeof CropSchema>;

export const LOOK_IDS = [
  "vivid",
  "warm",
  "cool",
  "vintage",
  "faded",
  "dreamy",
  "bw",
  "noir",
  "cinematic",
  "film",
  "bleach",
  "golden",
  "night",
  "pastel",
  "sickly",
  "sepia",
] as const;
export type LookId = (typeof LOOK_IDS)[number];

export const MOVEMENTS = ["shake", "pulse", "flicker", "glitch", "handheld", "strobe"] as const;
export type Movement = (typeof MOVEMENTS)[number];

export const KEY_COLORS = ["green", "blue"] as const;
export type KeyColor = (typeof KEY_COLORS)[number];

const AdjustmentSchema = z.number().min(-100).max(100).optional();
const AmountSchema = z.number().min(0).max(100).optional();

/** How a picture or clip is treated. Everything unset draws it as it was filmed. */
export const EffectsSchema = z.object({
  look: z.enum(LOOK_IDS).optional(),
  /** 0 is unchanged. */
  brightness: AdjustmentSchema,
  contrast: AdjustmentSchema,
  saturation: AdjustmentSchema,
  /** Below 0 is cooler, above 0 warmer. */
  warmth: AdjustmentSchema,
  /** Below 0 is greener, above 0 more magenta. */
  tint: AdjustmentSchema,
  /** The dark half of the picture. Black itself stays black. */
  shadows: AdjustmentSchema,
  /** The bright half of the picture. White itself stays white. */
  highlights: AdjustmentSchema,
  /** Lifts black to grey, like a faded print. */
  fade: AmountSchema,
  blur: AmountSchema,
  /** Darkened corners. */
  vignette: AmountSchema,
  /** Flipped left to right. */
  mirror: z.boolean().optional(),
  movement: z.enum(MOVEMENTS).optional(),
  /** Makes a green or blue screen see-through, so the layer under it shows. */
  key: z.enum(KEY_COLORS).optional(),
  /** How much of that color is removed. 50 when unset. */
  keyStrength: AmountSchema,
});
export type Effects = z.infer<typeof EffectsSchema>;

/** Corner rounding of a region, in percent of its shorter side. 50 makes a circle of a square box. */
export const RadiusSchema = z.number().min(0).max(50);

export const TransformSchema = z.object({
  x: z.number(),
  y: z.number(),
  scale: z.number().min(0.05).max(10),
  rotation: z.number(),
  fit: z.enum(FIT_MODES),
});
export type Transform = z.infer<typeof TransformSchema>;

export const TransitionSchema = z.object({
  type: z.enum(TRANSITION_TYPES),
  durationInFrames: z.number().int().min(1).max(90),
  /** Where it moves. Each type has its own default. */
  direction: z.enum(DIRECTIONS).optional(),
});
export type Transition = z.infer<typeof TransitionSchema>;

/** A line drawn around each letter, in pixels of the finished frame. */
export const TextOutlineSchema = z.object({
  color: z.string().min(1),
  width: z.number().min(0).max(20),
});
export type TextOutline = z.infer<typeof TextOutlineSchema>;

export const TextStyleSchema = z.object({
  fontFamily: z.string().min(1),
  fontSize: z.number().min(8).max(400),
  fontWeight: z.number().int().min(100).max(900),
  color: z.string().min(1),
  background: z.string().nullable(),
  align: z.enum(TEXT_ALIGNS),
  /** Shown in capitals. The text itself keeps its case. */
  uppercase: z.boolean().optional(),
  outline: TextOutlineSchema.optional(),
  /** Corner rounding of the background, in pixels. A large value makes a pill. */
  radius: z.number().min(0).max(400).optional(),
  italic: z.boolean().optional(),
  /** Extra space between letters, in pixels. */
  letterSpacing: z.number().min(-10).max(40).optional(),
  /** A CSS text-shadow, such as a soft glow or a hard drop shadow. */
  shadow: z.string().max(200).optional(),
  /** How the word being spoken stands out. Needs the caption's word timing; without it words are spread evenly. */
  activeWord: z
    .object({
      color: z.string().min(1).optional(),
      background: z.string().min(1).optional(),
      /** 1 is unchanged. */
      scale: z.number().min(0.5).max(2).optional(),
    })
    .optional(),
  /**
   * How words not yet spoken look: 0 hides them, so words appear as they are said; between 0 and 1
   * dims them, like karaoke. Unset shows every word from the start.
   */
  upcomingOpacity: z.number().min(0).max(1).optional(),
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const TextAnimationSchema = z.object({
  type: z.enum(TEXT_ANIMATIONS),
  durationInFrames: z.number().int().min(0).max(90),
});
export type TextAnimation = z.infer<typeof TextAnimationSchema>;

export const CaptionWordSchema = z.object({
  text: z.string().min(1).max(80),
  from: z.number().int().min(0),
  to: z.number().int().min(0),
});
export type CaptionWord = z.infer<typeof CaptionWordSchema>;

export const TextHighlightSchema = z.object({
  text: z.string().min(1).max(80),
  color: z.string().min(1),
});
export type TextHighlight = z.infer<typeof TextHighlightSchema>;

/**
 * Marks the items a layout style placed for one beat, so the beat can be rearranged together.
 * `name` is the layout of that beat, `role` what this item is in it. Items without it are left alone.
 */
export const LayoutTagSchema = z.object({
  style: z.string().min(1).max(40),
  beat: z.number().int().min(0),
  name: z.string().min(1).max(40),
  role: z.string().min(1).max(40),
});
export type LayoutTag = z.infer<typeof LayoutTagSchema>;

const ItemBaseSchema = {
  id: z.string().min(1),
  from: z.number().int().min(0),
  durationInFrames: z.number().int().min(1),
  transitionIn: TransitionSchema.nullable(),
  transitionOut: TransitionSchema.nullable(),
};

export const IMAGE_MOTIONS = ["zoom-in", "zoom-out", "pan-left", "pan-right", "pan-up", "pan-down"] as const;
export type ImageMotionKind = (typeof IMAGE_MOTIONS)[number];

/** A slow camera move over a still. `amount` is how far it travels, as a share of the frame. */
export const ImageMotionSchema = z.object({
  kind: z.enum(IMAGE_MOTIONS),
  amount: z.number().min(0).max(0.5),
});
export type ImageMotion = z.infer<typeof ImageMotionSchema>;

/** One point of an animated position. Values left out carry on from the point before. `at` counts frames from the clip's start. */
export const KeyframeSchema = z.object({
  at: z.number().int().min(0),
  x: z.number().min(-400).max(400).optional(),
  y: z.number().min(-400).max(400).optional(),
  scale: z.number().min(0.05).max(10).optional(),
  rotation: z.number().min(-3600).max(3600).optional(),
  opacity: z.number().min(0).max(1).optional(),
  /** How the move arrives at this point. */
  ease: z.enum(EASINGS).optional(),
});
export type Keyframe = z.infer<typeof KeyframeSchema>;
export const MAX_KEYFRAMES = 60;

/** One point of a volume line: the clip's volume is multiplied by `gain` there, and slides between points. */
export const LevelSchema = z.object({ at: z.number().int().min(0), gain: z.number().min(0).max(4) });
export type Level = z.infer<typeof LevelSchema>;
export const MAX_LEVELS = 400;

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 10;
const SpeedSchema = z.number().min(MIN_SPEED).max(MAX_SPEED).optional();

export const VideoItemSchema = z.object({
  ...ItemBaseSchema,
  kind: z.literal("video"),
  assetId: z.string().min(1),
  trimStart: z.number().int().min(0),
  volume: z.number().min(0).max(2),
  transform: TransformSchema,
  opacity: z.number().min(0).max(1),
  region: RegionSchema.optional(),
  focus: FocusSchema.optional(),
  radius: RadiusSchema.optional(),
  crop: CropSchema.optional(),
  effects: EffectsSchema.optional(),
  /** A slow camera move over the clip, the same moves a still can make. */
  motion: ImageMotionSchema.optional(),
  /** 1 or unset plays as filmed, 0.5 is half speed. */
  speed: SpeedSchema,
  /** The speed it reaches by its end, for a speed ramp. A ramped clip is silent. */
  speedTo: SpeedSchema,
  /** Plays its part of the file backwards, silently. */
  reverse: z.boolean().optional(),
  /** Holds the frame at `trimStart` for the whole clip, silently. */
  freeze: z.boolean().optional(),
  /** The clip's own sound comes up over this many frames, and goes down. */
  fadeIn: z.number().int().min(0).optional(),
  fadeOut: z.number().int().min(0).optional(),
  levels: z.array(LevelSchema).max(MAX_LEVELS).optional(),
  keyframes: z.array(KeyframeSchema).max(MAX_KEYFRAMES).optional(),
  blend: z.enum(BLEND_MODES).optional(),
  layout: LayoutTagSchema.optional(),
});
export type VideoItem = z.infer<typeof VideoItemSchema>;

export const ImageItemSchema = z.object({
  ...ItemBaseSchema,
  kind: z.literal("image"),
  assetId: z.string().min(1),
  transform: TransformSchema,
  opacity: z.number().min(0).max(1),
  motion: ImageMotionSchema.optional(),
  crop: CropSchema.optional(),
  effects: EffectsSchema.optional(),
  region: RegionSchema.optional(),
  focus: FocusSchema.optional(),
  radius: RadiusSchema.optional(),
  keyframes: z.array(KeyframeSchema).max(MAX_KEYFRAMES).optional(),
  blend: z.enum(BLEND_MODES).optional(),
  layout: LayoutTagSchema.optional(),
});
export type ImageItem = z.infer<typeof ImageItemSchema>;

export const SceneItemSchema = z.object({
  ...ItemBaseSchema,
  kind: z.literal("scene"),
  scene: SceneSchema,
  facts: z.array(FactSchema),
  quotes: z.array(SourcedQuoteSchema),
  trimStart: z.number().int().min(0),
  /** A sketch-explainer beat: drawn on paper instead of as a motion-graphics scene. */
  sketch: SketchSchema.optional(),
  /** A designed motion-graphics scene, timed to the words of the voice under it. */
  graphic: GraphicSchema.optional(),
  /** Where a sketch sits as a paper card over the video. Unset fills the frame. */
  region: RegionSchema.optional(),
  radius: RadiusSchema.optional(),
  layout: LayoutTagSchema.optional(),
});
export type SceneItem = z.infer<typeof SceneItemSchema>;

/** Marks text the editor made as captions, so they can be restyled or removed together. Unset is a plain title. */
export const TEXT_ROLES = ["caption"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

/** What an audio clip is for. Unset is any other sound. */
export const AUDIO_ROLES = ["music", "sfx", "voice"] as const;
export type AudioRole = (typeof AUDIO_ROLES)[number];

export const TextItemSchema = z.object({
  ...ItemBaseSchema,
  kind: z.literal("text"),
  role: z.enum(TEXT_ROLES).optional(),
  text: z.string(),
  style: TextStyleSchema,
  transform: TransformSchema,
  animationIn: TextAnimationSchema,
  animationOut: TextAnimationSchema,
  /** One word or phrase in the text drawn in a second color. */
  highlight: TextHighlightSchema.optional(),
  /** When each word is spoken, in frames from the start of this clip. Set on captions made from timed speech. */
  words: z.array(CaptionWordSchema).max(200).optional(),
  keyframes: z.array(KeyframeSchema).max(MAX_KEYFRAMES).optional(),
  layout: LayoutTagSchema.optional(),
});
export type TextItem = z.infer<typeof TextItemSchema>;

export const AudioItemSchema = z.object({
  ...ItemBaseSchema,
  kind: z.literal("audio"),
  role: z.enum(AUDIO_ROLES).optional(),
  assetId: z.string().min(1),
  trimStart: z.number().int().min(0),
  volume: z.number().min(0).max(2),
  fadeIn: z.number().int().min(0),
  fadeOut: z.number().int().min(0),
  speed: SpeedSchema,
  levels: z.array(LevelSchema).max(MAX_LEVELS).optional(),
});
export type AudioItem = z.infer<typeof AudioItemSchema>;

export const TimelineItemSchema = z.discriminatedUnion("kind", [
  VideoItemSchema,
  ImageItemSchema,
  SceneItemSchema,
  TextItemSchema,
  AudioItemSchema,
]);
export type TimelineItem = z.infer<typeof TimelineItemSchema>;

export const TrackSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(TRACK_KINDS),
  name: z.string(),
  muted: z.boolean(),
  hidden: z.boolean(),
  locked: z.boolean(),
  items: z.array(TimelineItemSchema),
});
export type Track = z.infer<typeof TrackSchema>;

/** A named moment: a beat of the music, or a note. It draws nothing in the finished video. */
export const MarkerSchema = z.object({
  id: z.string().min(1),
  at: z.number().int().min(0),
  label: z.string().max(80),
});
export type Marker = z.infer<typeof MarkerSchema>;
export const MAX_MARKERS = 500;

/** What is done to the whole video rather than to one clip. */
export const FinishSchema = z.object({
  /** What shows where there is no picture, and what a cut to black cuts to. A CSS color. */
  background: z.string().min(1).max(40).optional(),
  /** Width over height of the picture area, with black bars around it. 2.39 is wide cinema. */
  letterbox: z.number().min(0.4).max(4).optional(),
  /** Moving film grain over the picture. */
  grain: z.number().min(0).max(100).optional(),
  /** The loudness the export is brought to, in LUFS. Unset leaves the mix as it is. */
  loudness: z.number().min(-31).max(-9).optional(),
});
export type Finish = z.infer<typeof FinishSchema>;

export const TimelineSchema = z.object({
  version: z.literal(1),
  format: z.enum(VIDEO_FORMATS),
  tracks: z.array(TrackSchema).min(1),
  assets: z.array(AssetSchema),
  markers: z.array(MarkerSchema).max(MAX_MARKERS).optional(),
  finish: FinishSchema.optional(),
});
export type Timeline = z.infer<typeof TimelineSchema>;

export type VisualItem = VideoItem | ImageItem | SceneItem;

export const defaultTransform = (): Transform => ({
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  fit: "cover",
});

export const defaultTextStyle = (): TextStyle => ({
  fontFamily: "Inter, system-ui, sans-serif",
  fontSize: 72,
  fontWeight: 700,
  color: "#FFFFFF",
  background: null,
  align: "center",
});

export const defaultTextAnimation = (): TextAnimation => ({
  type: "fade",
  durationInFrames: 10,
});

export const newId = () => crypto.randomUUID();

export const makeTrack = (kind: TrackKind, name: string, id = newId()): Track => ({
  id,
  kind,
  name,
  muted: false,
  hidden: false,
  locked: false,
  items: [],
});

export const emptyTimeline = (format: VideoFormat = "9:16"): Timeline => ({
  version: 1,
  format,
  tracks: [makeTrack("visual", "Video"), makeTrack("text", "Text"), makeTrack("audio", "Audio")],
  assets: [],
});

export const timelineDurationInFrames = (timeline: Timeline) => {
  let end = 0;
  for (const track of timeline.tracks) {
    for (const item of track.items) {
      end = Math.max(end, item.from + item.durationInFrames);
    }
  }
  return Math.max(FPS, end);
};

export const trackKindForItem = (kind: ItemKind): TrackKind => {
  if (kind === "text") return "text";
  if (kind === "audio") return "audio";
  return "visual";
};

export const itemFitsTrack = (itemKind: ItemKind, trackKind: TrackKind) =>
  trackKindForItem(itemKind) === trackKind;

export const findItem = (timeline: Timeline, itemId: string) => {
  for (const track of timeline.tracks) {
    const item = track.items.find((entry) => entry.id === itemId);
    if (item) return { track, item };
  }
  return null;
};

export const findTrack = (timeline: Timeline, trackId: string) =>
  timeline.tracks.find((track) => track.id === trackId) ?? null;

export const assetById = (timeline: Timeline, assetId: string) =>
  timeline.assets.find((asset) => asset.id === assetId) ?? null;

/** True when a silent video clip's sound sits on an audio track as a clip of its own. */
export const soundIsSeparate = (timeline: Timeline, item: VideoItem) =>
  item.volume === 0 &&
  timeline.tracks.some((track) => track.items.some((entry) => entry.kind === "audio" && entry.assetId === item.assetId));

export const hasTransform = (item: TimelineItem): item is VideoItem | ImageItem | TextItem =>
  item.kind === "video" || item.kind === "image" || item.kind === "text";

export const hasTrimStart = (item: TimelineItem): item is VideoItem | AudioItem | SceneItem =>
  item.kind === "video" || item.kind === "audio" || item.kind === "scene";
