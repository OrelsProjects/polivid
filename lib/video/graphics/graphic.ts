import { z } from "zod";

/**
 * One designed scene of a motion-graphics video. The model picks from these building blocks and
 * says which word each one lands on; the app checks it, times it, sizes it and draws it.
 * Every time here is in frames from the start of the scene.
 */
export const GRAPHIC_KINDS = ["text", "icon", "number", "ring", "bars", "steps", "list", "compare"] as const;
export type GraphicKind = (typeof GRAPHIC_KINDS)[number];

export const GRAPHIC_LAYOUTS = ["center", "left", "split"] as const;
export type GraphicLayout = (typeof GRAPHIC_LAYOUTS)[number];

export const GRAPHIC_TONES = ["base", "accent", "invert"] as const;
export type GraphicTone = (typeof GRAPHIC_TONES)[number];

export const GRAPHIC_BACKDROPS = ["plain", "grid", "dots", "rings", "glow"] as const;
export type GraphicBackdrop = (typeof GRAPHIC_BACKDROPS)[number];

export const GRAPHIC_ENTERS = ["cut", "wipe", "rise", "circle", "slide", "split"] as const;
export type GraphicEnter = (typeof GRAPHIC_ENTERS)[number];

export const GRAPHIC_CAMERAS = ["still", "push", "pull", "drift"] as const;
export type GraphicCamera = (typeof GRAPHIC_CAMERAS)[number];

export const TEXT_SIZES = ["hero", "title", "body"] as const;
export type GraphicTextSize = (typeof TEXT_SIZES)[number];

export const TEXT_MOTIONS = ["words", "slam", "wave", "rise", "pop", "type"] as const;
export type GraphicTextMotion = (typeof TEXT_MOTIONS)[number];

/** Motions that bring each word in as it is said. The rest bring in the whole phrase. */
export const landsByWord = (motion: string | undefined) => motion === "words" || motion === "slam" || motion === "wave";

/** How an element comes in. Without one, each kind has its own way. */
export const GRAPHIC_ARRIVALS = ["pop", "drop", "rise", "from-left", "from-right", "zoom", "spin", "flip"] as const;
export type GraphicArrival = (typeof GRAPHIC_ARRIVALS)[number];

/** How an element keeps moving once it is in. */
export const GRAPHIC_IDLES = ["float", "pulse", "shake", "sway", "spin"] as const;
export type GraphicIdle = (typeof GRAPHIC_IDLES)[number];

/** A one-off burst over the whole scene. */
export const GRAPHIC_EFFECTS = ["confetti", "sparks", "flash", "shake"] as const;
export type GraphicEffect = (typeof GRAPHIC_EFFECTS)[number];

/** How a scene clears before the next one. Without one, it lifts and fades. */
export const GRAPHIC_EXITS = ["fade", "drop", "zoom", "left", "right"] as const;
export type GraphicExit = (typeof GRAPHIC_EXITS)[number];

/** How the stressed words of a text stand out. */
export const TEXT_MARKS = ["none", "color", "box", "underline"] as const;
export type GraphicTextMark = (typeof TEXT_MARKS)[number];

/** Icons the app can draw. Kept here, without the drawings, so the server can check a name. */
export const GRAPHIC_ICONS = [
  "alarm", "alert", "arrow-down", "arrow-right", "arrow-up", "award", "bank", "battery", "bell", "book", "brain",
  "briefcase", "calendar", "camera", "car", "cart", "chart-down", "chart-up", "chat", "check", "clock", "cloud",
  "code", "coffee", "compass", "cpu", "credit-card", "crown", "database", "dollar", "eye", "factory", "file",
  "film", "flag", "flame", "folder", "gift", "globe", "graduation", "hammer", "handshake", "headphones", "heart",
  "home", "hourglass", "image", "key", "laptop", "layers", "leaf", "lightbulb", "link", "lock", "mail", "map",
  "megaphone", "mic", "moon", "mountain", "music", "package", "pen", "percent", "phone", "pie-chart", "pin",
  "plane", "play", "puzzle", "question", "refresh", "robot", "rocket", "scale", "scissors", "search", "settings",
  "shield", "smile", "sparkles", "star", "stop", "sun", "target", "thumbs-down", "thumbs-up", "trash", "trophy",
  "truck", "unlock", "user", "users", "video", "wallet", "wand", "wifi", "wrench", "x", "zap",
] as const;
export type GraphicIcon = (typeof GRAPHIC_ICONS)[number];

export const isGraphicIcon = (value: unknown): value is GraphicIcon =>
  typeof value === "string" && (GRAPHIC_ICONS as readonly string[]).includes(value);

const At = z.number().int().min(0);

export const GraphicWordSchema = z.object({
  text: z.string().min(1).max(80),
  at: At,
  strong: z.boolean().optional(),
});
export type GraphicWord = z.infer<typeof GraphicWordSchema>;

export const GraphicPartSchema = z.object({
  label: z.string().min(1).max(60),
  value: z.string().max(16).optional(),
  icon: z.enum(GRAPHIC_ICONS).optional(),
  at: At,
});
export type GraphicPart = z.infer<typeof GraphicPartSchema>;

export const GraphicElementSchema = z.object({
  kind: z.enum(GRAPHIC_KINDS),
  at: At,
  /** Text only. */
  words: z.array(GraphicWordSchema).max(40).optional(),
  size: z.enum(TEXT_SIZES).optional(),
  motion: z.enum(TEXT_MOTIONS).optional(),
  mark: z.enum(TEXT_MARKS).optional(),
  /** Text only: when a line is drawn through it. */
  strikeAt: At.optional(),
  arrive: z.enum(GRAPHIC_ARRIVALS).optional(),
  idle: z.enum(GRAPHIC_IDLES).optional(),
  icon: z.enum(GRAPHIC_ICONS).optional(),
  /** A figure as written, such as "43%", or a caption under an icon, number or ring. */
  value: z.string().max(16).optional(),
  label: z.string().max(60).optional(),
  parts: z.array(GraphicPartSchema).max(5).optional(),
});
export type GraphicElement = z.infer<typeof GraphicElementSchema>;

const Color = z.string().regex(/^#[0-9a-f]{6}$/i);

export const GraphicThemeSchema = z.object({
  background: Color,
  background2: Color,
  ink: Color,
  accent: Color,
  /** Bundled font for big type. */
  display: z.string().min(1).max(60),
  /** Bundled font for labels. */
  body: z.string().min(1).max(60),
});
export type GraphicTheme = z.infer<typeof GraphicThemeSchema>;

export const GraphicSchema = z.object({
  layout: z.enum(GRAPHIC_LAYOUTS),
  tone: z.enum(GRAPHIC_TONES),
  /** The tone of the scene before, which this one's entrance covers. */
  fromTone: z.enum(GRAPHIC_TONES).optional(),
  backdrop: z.enum(GRAPHIC_BACKDROPS),
  enter: z.enum(GRAPHIC_ENTERS),
  camera: z.enum(GRAPHIC_CAMERAS),
  exit: z.enum(GRAPHIC_EXITS).optional(),
  effect: z.enum(GRAPHIC_EFFECTS).optional(),
  effectAt: At.optional(),
  /** Length the scene was designed for. */
  frames: z.number().int().min(1),
  /** The last scene holds instead of clearing the screen. */
  last: z.boolean().optional(),
  theme: GraphicThemeSchema,
  elements: z.array(GraphicElementSchema).min(1).max(4),
});
export type Graphic = z.infer<typeof GraphicSchema>;

/** Everything a scene says on screen, for the timeline label and the scene list. */
export const graphicText = (graphic: Pick<Graphic, "elements">) =>
  graphic.elements
    .flatMap((element) => [
      (element.words ?? []).map((word) => word.text).join(" "),
      element.value ?? "",
      element.label ?? "",
      ...(element.parts ?? []).map((part) => [part.label, part.value].filter(Boolean).join(" ")),
    ])
    .filter(Boolean)
    .join(" · ");

/**
 * Rewrites a text element, keeping its timing: each word keeps the moment of the word it replaces,
 * and extra words land with the last one. An empty text changes nothing.
 */
export const retextElement = (element: GraphicElement, text: string): GraphicElement => {
  const old = element.words ?? [];
  const next = text.split(/\s+/).filter(Boolean).slice(0, 40);
  if (next.length === 0 || old.length === 0) return element;
  return {
    ...element,
    words: next.map((word, index) => {
      const from = old[Math.min(index, old.length - 1)]!;
      return { text: word.slice(0, 80), at: from.at, ...(from.strong && index < old.length ? { strong: true } : {}) };
    }),
  };
};
