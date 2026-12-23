import type { CSSProperties, ReactNode } from "react";
import {
  AlarmClock, ArrowDown, ArrowRight, ArrowUp, Award, BatteryFull, Bell, BookOpen, Bot, Brain, Briefcase, Calendar, Camera, Car,
  ChartPie, Check, CircleQuestionMark, Clock, Cloud, Code, Coffee, Compass, Cpu, CreditCard, Crown, Database, DollarSign, Eye, Factory,
  FileText, Film, Flag, Flame, Folder, Gift, Globe, GraduationCap, Hammer, Handshake, Headphones, Heart, Hourglass, House, Image, Key,
  Landmark, Laptop, Layers, Leaf, Lightbulb, Link, Lock, LockOpen, Mail, Map, MapPin, Megaphone, MessageCircle, Mic, Moon, Mountain,
  Music, OctagonX, Package, Pen, Percent, Plane, Play, Puzzle, RefreshCw, Rocket, Scale, Scissors, Search, Settings, Shield,
  ShoppingCart, Smartphone, Smile, Sparkles, Star, Sun, Target, ThumbsDown, ThumbsUp, Trash2, TrendingDown, TrendingUp, TriangleAlert,
  Trophy, Truck, User, Users, Video, Wallet, WandSparkles, Wifi, Wrench, X, Zap, type LucideIcon,
} from "lucide-react";
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  CARD_PADDING, fitScene, ICON_SIZE, LINE_HEIGHT, PART_GAP, RING_SIZE, safeBox, STACK_GAP, type FittedElement,
} from "@/lib/video/graphics/fit";
import { graphicText, landsByWord } from "@/lib/video/graphics/graphic";
import type { Graphic, GraphicArrival, GraphicBackdrop, GraphicEffect, GraphicElement, GraphicExit, GraphicIcon, GraphicIdle, GraphicPart } from "@/lib/video/graphics/graphic";
import { paletteFor, type GraphicPalette } from "@/lib/video/graphics/theme";

const ICONS: Record<GraphicIcon, LucideIcon> = {
  alarm: AlarmClock, alert: TriangleAlert, "arrow-down": ArrowDown, "arrow-right": ArrowRight, "arrow-up": ArrowUp, award: Award,
  bank: Landmark, battery: BatteryFull, bell: Bell, book: BookOpen, brain: Brain, briefcase: Briefcase, calendar: Calendar,
  camera: Camera, car: Car, cart: ShoppingCart, "chart-down": TrendingDown, "chart-up": TrendingUp, chat: MessageCircle, check: Check,
  clock: Clock, cloud: Cloud, code: Code, coffee: Coffee, compass: Compass, cpu: Cpu, "credit-card": CreditCard, crown: Crown,
  database: Database, dollar: DollarSign, eye: Eye, factory: Factory, file: FileText, film: Film, flag: Flag, flame: Flame,
  folder: Folder, gift: Gift, globe: Globe, graduation: GraduationCap, hammer: Hammer, handshake: Handshake, headphones: Headphones,
  heart: Heart, home: House, hourglass: Hourglass, image: Image, key: Key, laptop: Laptop, layers: Layers, leaf: Leaf,
  lightbulb: Lightbulb, link: Link, lock: Lock, mail: Mail, map: Map, megaphone: Megaphone, mic: Mic, moon: Moon, mountain: Mountain,
  music: Music, package: Package, pen: Pen, percent: Percent, phone: Smartphone, "pie-chart": ChartPie, pin: MapPin, plane: Plane,
  play: Play, puzzle: Puzzle, question: CircleQuestionMark, refresh: RefreshCw, robot: Bot, rocket: Rocket, scale: Scale,
  scissors: Scissors, search: Search, settings: Settings, shield: Shield, smile: Smile, sparkles: Sparkles, star: Star, stop: OctagonX,
  sun: Sun, target: Target, "thumbs-down": ThumbsDown, "thumbs-up": ThumbsUp, trash: Trash2, trophy: Trophy, truck: Truck,
  unlock: LockOpen, user: User, users: Users, video: Video, wallet: Wallet, wand: WandSparkles, wifi: Wifi, wrench: Wrench, x: X, zap: Zap,
};

const ENTER_FRAMES = 14;
const EXIT_FRAMES = 7;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Drawing tools every element shares, all read off one frame counter. */
interface Stage {
  frame: number;
  fps: number;
  palette: GraphicPalette;
  display: string;
  body: string;
}

const displayWeight = (font: string) => (font === "Montserrat" ? 900 : 700);

/** A smooth arrival, from 0 at `at` to 1. */
const settle = (stage: Stage, at: number, length = 16) =>
  spring({ frame: stage.frame - at, fps: stage.fps, config: { damping: 200 }, durationInFrames: length });

/** An arrival that overshoots a little before it settles. */
const bounce = (stage: Stage, at: number) =>
  spring({ frame: stage.frame - at, fps: stage.fps, config: { damping: 11, stiffness: 170, mass: 0.7 } });

const draw = (stage: Stage, at: number, length = 16) =>
  interpolate(stage.frame - at, [0, length], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });

/** An asked-for way in, for a whole element, one of its parts, or one word. */
const arrival = (stage: Stage, how: GraphicArrival, at: number): { opacity: number; transform: string } => {
  const smooth = settle(stage, at, 14);
  const springy = bounce(stage, at);
  const opacity = stage.frame < at ? 0 : Math.min(1, smooth * 2);
  const far = 900;
  switch (how) {
    case "pop":
      return { opacity, transform: `scale(${springy})` };
    case "drop":
      return { opacity, transform: `translateY(${(springy - 1) * far * 0.6}px)` };
    case "rise":
      return { opacity, transform: `translateY(${(1 - smooth) * far * 0.4}px)` };
    case "from-left":
      return { opacity, transform: `translateX(${(smooth - 1) * far}px)` };
    case "from-right":
      return { opacity, transform: `translateX(${(1 - smooth) * far}px)` };
    case "zoom":
      return { opacity, transform: `scale(${1 + (1 - smooth) * 2.4})` };
    case "spin":
      return { opacity, transform: `rotate(${(smooth - 1) * 360}deg) scale(${smooth})` };
    case "flip":
      return { opacity, transform: `perspective(1400px) rotateX(${(1 - smooth) * -92}deg)` };
  }
};

/** Movement that goes on after something is in. It eases in, so it never jumps. An icon turns by itself. */
const idling = (stage: Stage, how: GraphicIdle | undefined, at: number) => {
  const time = stage.frame - at - 14;
  if (!how || how === "spin" || time <= 0) return undefined;
  const ease = Math.min(1, time / 12);
  switch (how) {
    case "float":
      return `translateY(${Math.sin(time / 14) * 16 * ease}px)`;
    case "pulse":
      return `scale(${1 + Math.sin(time / 5) * 0.045 * ease})`;
    case "shake":
      return `translate(${Math.sin(time * 1.9) * 7 * ease}px, ${Math.cos(time * 2.3) * 4 * ease}px)`;
    case "sway":
      return `rotate(${Math.sin(time / 11) * 3.5 * ease}deg)`;
  }
};

const EFFECT_FRAMES: Record<GraphicEffect, number> = { confetti: 90, sparks: 22, flash: 9, shake: 16 };

/** The burst drawn over a scene. A shake moves the scene itself, so it draws nothing. */
function Effect({ kind, at, frame, palette, accent, width, height }: { kind: GraphicEffect; at: number; frame: number; palette: GraphicPalette; accent: string; width: number; height: number }) {
  const time = frame - at;
  if (time < 0 || time > EFFECT_FRAMES[kind] || kind === "shake") return null;
  if (kind === "flash") return <AbsoluteFill style={{ background: palette.ink, opacity: 0.85 * (1 - time / EFFECT_FRAMES.flash) }} />;
  const side = Math.min(width, height);
  const colors = [palette.accent, palette.ink, accent, "#FF5D73", "#3ECFB2", "#5B8DEF"];
  if (kind === "sparks") {
    const reach = Easing.out(Easing.cubic)(time / EFFECT_FRAMES.sparks);
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0 }} aria-hidden>
        {Array.from({ length: 28 }, (_, index) => {
          const angle = (index / 28) * Math.PI * 2 + random(`spark-${index}`) * 0.2;
          const far = side * (0.42 + random(`reach-${index}`) * 0.3);
          const point = (share: number) => [width / 2 + Math.cos(angle) * far * share, height / 2 + Math.sin(angle) * far * share] as const;
          const [x1, y1] = point(Math.max(0.3, reach * 0.8));
          const [x2, y2] = point(Math.max(0.3, reach));
          return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke={palette.accent} strokeWidth={9} strokeLinecap="round" opacity={1 - reach * 0.9} />;
        })}
      </svg>
    );
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {Array.from({ length: 110 }, (_, index) => {
        const left = index % 2 === 0;
        const push = 0.35 + random(`push-${index}`) * 0.75;
        const lift = height * (0.018 + random(`lift-${index}`) * 0.026);
        // Thrown up from both lower corners, slowed by the air, then falling.
        const out = 1 - Math.exp(-time / 14);
        const x = (left ? 0 : width) + (left ? 1 : -1) * width * push * out + Math.sin(time / 6 + index) * 14;
        const y = height * 0.82 - lift * 18 * out + 0.00026 * height * time * time;
        const size = side * (0.012 + random(`size-${index}`) * 0.014);
        return (
          <div
            key={index}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: size,
              height: size * (index % 3 === 0 ? 1 : 1.9),
              borderRadius: index % 3 === 0 ? "50%" : 3,
              background: colors[index % colors.length],
              opacity: interpolate(time, [0, 2, 68, EFFECT_FRAMES.confetti], [0, 1, 1, 0], clamp),
              transform: `rotate(${time * (6 + random(`turn-${index}`) * 14)}deg) rotateX(${time * 17 + index * 40}deg)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
}

/** How far a scene has gone when it is `leave` of the way out. */
const leaving = (exit: GraphicExit | undefined, leave: number, width: number, height: number) => {
  switch (exit) {
    case "fade":
      return "";
    case "drop":
      return `translateY(${leave * height * 0.5}px)`;
    case "zoom":
      return `scale(${1 + leave * 0.8})`;
    case "left":
      return `translateX(${-leave * width}px)`;
    case "right":
      return `translateX(${leave * width}px)`;
    default:
      return `translateY(${-leave * height * 0.03}px)`;
  }
};

function Backdrop({ kind, palette, frame, width, height }: { kind: GraphicBackdrop; palette: GraphicPalette; frame: number; width: number; height: number }) {
  const side = Math.min(width, height);
  if (kind === "grid" || kind === "dots") {
    const cell = side / 12;
    const shift = (frame * 0.35) % cell;
    return (
      <AbsoluteFill
        style={{
          opacity: kind === "grid" ? 0.09 : 0.16,
          backgroundImage:
            kind === "grid"
              ? `linear-gradient(${palette.ink} 2px, transparent 2px), linear-gradient(90deg, ${palette.ink} 2px, transparent 2px)`
              : `radial-gradient(${palette.ink} 3.5px, transparent 4px)`,
          backgroundSize: `${cell}px ${cell}px`,
          backgroundPosition: `${shift}px ${shift}px`,
          maskImage: "radial-gradient(ellipse at center, transparent 20%, black 85%)",
        }}
      />
    );
  }
  if (kind === "rings") {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", inset: 0, opacity: 0.13 }} aria-hidden>
        {[0.34, 0.52, 0.72, 0.95].map((size, index) => (
          <circle
            key={size}
            cx={width / 2}
            cy={height / 2}
            r={side * (size + 0.012 * Math.sin((frame + index * 22) / 26))}
            fill="none"
            stroke={palette.accent}
            strokeWidth={3}
            strokeDasharray={index % 2 ? "6 26" : undefined}
          />
        ))}
      </svg>
    );
  }
  if (kind === "glow") {
    const x = 50 + 16 * Math.sin(frame / 70);
    const y = 42 + 10 * Math.cos(frame / 84);
    return <AbsoluteFill style={{ opacity: 0.26, background: `radial-gradient(circle at ${x}% ${y}%, ${palette.accent} 0%, transparent 52%)` }} />;
  }
  return null;
}

/** The scene on its own background, arriving together over the color of the scene before it. */
function Ground({ graphic, frame, width, height, palette, children }: { graphic: Graphic; frame: number; width: number; height: number; palette: GraphicPalette; children: ReactNode }) {
  const enters = graphic.enter !== "cut" && graphic.fromTone !== undefined && frame < ENTER_FRAMES;
  const open = enters ? interpolate(frame, [0, ENTER_FRAMES], [0, 1], { ...clamp, easing: Easing.bezier(0.7, 0, 0.2, 1) }) : 1;
  const clip = (amount: number) =>
    graphic.enter === "wipe"
      ? `inset(0 ${(1 - amount) * 100}% 0 0)`
      : graphic.enter === "rise"
        ? `inset(${(1 - amount) * 100}% 0 0 0)`
        : graphic.enter === "split"
          ? `inset(0 ${(1 - amount) * 50}%)`
          : graphic.enter === "slide"
            ? `inset(0 0 0 ${(1 - amount) * 100}%)`
            : `circle(${amount * 0.6 * Math.hypot(width, height)}px at 50% 50%)`;
  const before = enters ? paletteFor(graphic.theme, graphic.fromTone ?? "base") : null;
  const ground: CSSProperties = { background: `linear-gradient(160deg, ${palette.background}, ${palette.background2})` };
  return (
    <>
      {before && <AbsoluteFill style={{ background: `linear-gradient(160deg, ${before.background}, ${before.background2})` }} />}
      {/* A band of color runs ahead of the new background, so a change between two alike scenes still shows. */}
      {enters && <AbsoluteFill style={{ background: before?.background.toLowerCase() === graphic.theme.accent.toLowerCase() ? before.ink : graphic.theme.accent, clipPath: clip(Math.min(1, open * 1.25)) }} />}
      <AbsoluteFill style={{ ...ground, ...(enters ? { clipPath: clip(open) } : {}) }}>
        <Backdrop kind={graphic.backdrop} palette={palette} frame={frame} width={width} height={height} />
        {/* On a slide the scene travels in with its background instead of being uncovered. */}
        {graphic.enter === "slide" && enters ? <AbsoluteFill style={{ transform: `translateX(${(1 - open) * 100}%)` }}>{children}</AbsoluteFill> : children}
      </AbsoluteFill>
    </>
  );
}

function TextBlock({ element, fit, stage, align }: { element: GraphicElement; fit: FittedElement; stage: Stage; align: "center" | "flex-start" }) {
  const { palette } = stage;
  const words = element.words ?? [];
  const motion = element.motion ?? "words";
  const byWord = landsByWord(motion);
  const mark = element.mark === "color" && !palette.accentStandsOut ? "box" : element.mark;
  const block = motion === "pop" ? bounce(stage, element.at) : 1;
  const letters = words.reduce((sum, word) => sum + word.text.length, 0);
  const typed = (stage.frame - element.at) / Math.max(1, Math.min(1.1, 26 / Math.max(1, letters)));
  /** Letters before each word, for the typing motion. */
  const lettersBefore = words.map((_, index) => words.slice(0, index).reduce((sum, word) => sum + word.text.length, 0));
  return (
    <div
      dir="auto"
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align,
        columnGap: fit.type * 0.28,
        fontFamily: `'${stage.display}', sans-serif`,
        fontWeight: displayWeight(stage.display),
        fontSize: fit.type,
        lineHeight: LINE_HEIGHT,
        letterSpacing: "-0.015em",
        color: palette.ink,
        opacity: motion === "pop" ? Math.min(1, block * 1.4) : 1,
        transform: motion === "pop" ? `scale(${0.6 + 0.4 * block})` : undefined,
      }}
    >
      {words.map((word, index) => {
        const at = motion === "rise" ? word.at + index * 2 : word.at;
        const show = byWord ? bounce(stage, at) : motion === "rise" ? settle(stage, at, 18) : 1;
        const start = lettersBefore[index]!;
        const shown = motion === "type" ? Math.max(0, Math.min(word.text.length, Math.floor(typed) - start)) : word.text.length;
        const strong = Boolean(word.strong) && mark !== "none";
        const boxed = strong && mark === "box";
        const boxAt = byWord ? at : at + 6;
        const hit = motion === "slam" ? interpolate(stage.frame - at, [0, 6], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) }) : 1;
        const bob = motion === "wave" ? Math.sin((stage.frame - index * 5) / 7) * fit.type * 0.09 : 0;
        const landing = !byWord
          ? { opacity: 1, transform: undefined }
          : element.arrive
            ? arrival(stage, element.arrive, at)
            : motion === "slam"
              ? { opacity: stage.frame < at ? 0 : Math.min(1, 0.2 + hit), transform: `scale(${1 + (1 - hit) * 1.9})` }
              : { opacity: Math.min(1, show * 1.5), transform: `translateY(${(1 - show) * fit.type * 0.35 + bob}px) scale(${0.82 + 0.18 * show})` };
        const fill = boxed ? draw(stage, boxAt, 9) : 0;
        const struck = element.strikeAt === undefined ? 0 : draw(stage, element.strikeAt + index * 2, 8);
        return (
          <span
            key={index}
            style={{
              position: "relative",
              display: "inline-block",
              whiteSpace: "pre",
              opacity: landing.opacity,
              ...(motion === "rise" ? { overflow: "hidden" } : {}),
              transform: landing.transform,
              color: strong && mark === "color" ? palette.accent : undefined,
            }}
          >
            {boxed && (
              <span
                style={{
                  position: "absolute",
                  inset: `${fit.type * 0.04}px ${-fit.type * 0.1}px ${fit.type * 0.02}px`,
                  borderRadius: fit.type * 0.12,
                  background: palette.accent,
                  transform: `scaleX(${fill})`,
                  transformOrigin: "0 50%",
                }}
              />
            )}
            <span
              style={{
                position: "relative",
                display: "inline-block",
                color: boxed && fill > 0.5 ? palette.onAccent : undefined,
                transform: motion === "rise" ? `translateY(${(1 - show) * 110}%)` : undefined,
              }}
            >
              {/* Letters still to come keep their space, so the line never reflows. */}
              {word.text.slice(0, shown)}
              {shown < word.text.length && <span style={{ opacity: 0 }}>{word.text.slice(shown)}</span>}
            </span>
            {strong && mark === "underline" && (
              <span
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: fit.type * 0.02,
                  height: fit.type * 0.09,
                  borderRadius: fit.type,
                  background: palette.accent,
                  transform: `scaleX(${draw(stage, at + 5, 12)})`,
                  transformOrigin: "0 50%",
                }}
              />
            )}
            {struck > 0 && (
              <span
                style={{
                  position: "absolute",
                  left: -fit.type * 0.12,
                  right: -fit.type * 0.12,
                  top: "50%",
                  height: fit.type * 0.09,
                  background: palette.accentStandsOut ? palette.accent : palette.ink,
                  transform: `scaleX(${struck})`,
                  transformOrigin: "0 50%",
                }}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}

function Caption({ text, size, at, stage, align }: { text?: string; size: number; at: number; stage: Stage; align: "center" | "flex-start" }) {
  if (!text) return null;
  const show = settle(stage, at, 16);
  return (
    <div
      dir="auto"
      style={{
        fontFamily: `'${stage.body}', sans-serif`,
        fontWeight: 600,
        fontSize: size,
        lineHeight: 1.25,
        marginTop: 18,
        textAlign: align === "center" ? "center" : "start",
        color: stage.palette.ink,
        opacity: show * 0.86,
        transform: `translateY(${(1 - show) * 22}px)`,
      }}
    >
      {text}
    </div>
  );
}

/** An icon that draws its own lines. */
function DrawnIcon({ name, size, at, stage, color, weight = 1.7 }: { name: GraphicIcon; size: number; at: number; stage: Stage; color: string; weight?: number }) {
  const Icon = ICONS[name];
  const done = draw(stage, at, 20);
  // Longer than any line in the set, so each one starts hidden and is drawn from its beginning.
  const dash = 72;
  return (
    <Icon
      size={size}
      color={color}
      strokeWidth={weight}
      aria-hidden
      style={{ overflow: "visible", opacity: stage.frame < at ? 0 : 1, ...(done < 1 ? { strokeDasharray: dash, strokeDashoffset: dash * (1 - done) } : {}) }}
    />
  );
}

function IconBlock({ element, stage, align, fit }: { element: GraphicElement; stage: Stage; align: "center" | "flex-start"; fit: FittedElement }) {
  const pop = bounce(stage, element.at);
  const float = Math.sin((stage.frame - element.at) / 22) * 7;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align }}>
      <div
        style={{
          width: ICON_SIZE,
          height: ICON_SIZE,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: `${stage.palette.accent}26`,
          transform: `translateY(${element.idle && element.idle !== "float" ? 0 : float}px) scale(${pop})${element.idle === "spin" ? ` rotate(${Math.max(0, stage.frame - element.at - 14) * 5}deg)` : ""}`,
        }}
      >
        {element.icon && <DrawnIcon name={element.icon} size={ICON_SIZE * 0.56} at={element.at + 4} stage={stage} color={stage.palette.accent} />}
      </div>
      <Caption text={element.label} size={fit.label} at={element.at + 8} stage={stage} align={align} />
    </div>
  );
}

const FIGURE = /^(\D*)(\d[\d,]*(?:\.\d+)?)(.*)$/;

/** A figure part of the way through counting up, written the way the person wrote it. A year doesn't count. */
const counted = (value: string, share: number) => {
  const match = FIGURE.exec(value);
  if (!match || share >= 1) return value;
  const [, lead = "", digits = "", tail = ""] = match;
  const target = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(target) || (/^(19|20)\d\d$/.test(digits) && !lead.trim() && !tail.trim()) || /\d/.test(tail)) return value;
  const decimals = digits.split(".")[1]?.length ?? 0;
  const now = (target * share).toFixed(decimals);
  return `${lead}${digits.includes(",") ? Number(now).toLocaleString("en-US", { minimumFractionDigits: decimals }) : now}${tail}`;
};

const countShare = (stage: Stage, at: number) => interpolate(stage.frame - at, [0, 26], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });

function NumberBlock({ element, stage, align, fit }: { element: GraphicElement; stage: Stage; align: "center" | "flex-start"; fit: FittedElement }) {
  const pop = bounce(stage, element.at);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align }}>
      <div
        style={{
          fontFamily: `'${stage.display}', sans-serif`,
          fontWeight: displayWeight(stage.display),
          fontSize: fit.type,
          lineHeight: 1.05,
          letterSpacing: "-0.03em",
          fontVariantNumeric: "tabular-nums",
          whiteSpace: "nowrap",
          color: stage.palette.accent,
          opacity: Math.min(1, pop * 1.5),
          transform: `scale(${0.7 + 0.3 * pop})`,
        }}
      >
        {counted(element.value ?? "", countShare(stage, element.at))}
      </div>
      <Caption text={element.label} size={fit.label} at={element.at + 8} stage={stage} align={align} />
    </div>
  );
}

const amount = (value: string | undefined) => Number((value ?? "").replace(/[^\d.]/g, "")) || 0;

function RingBlock({ element, stage, align, fit }: { element: GraphicElement; stage: Stage; align: "center" | "flex-start"; fit: FittedElement }) {
  const share = Math.min(1, amount(element.value) / 100);
  const run = countShare(stage, element.at);
  const pop = settle(stage, element.at, 14);
  const radius = RING_SIZE / 2 - 24;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align }}>
      <div style={{ position: "relative", width: RING_SIZE, height: RING_SIZE, opacity: pop, transform: `scale(${0.85 + 0.15 * pop})` }}>
        <svg width={RING_SIZE} height={RING_SIZE} aria-hidden style={{ transform: "rotate(-90deg)" }}>
          <circle cx={RING_SIZE / 2} cy={RING_SIZE / 2} r={radius} fill="none" stroke={stage.palette.ink} strokeOpacity={0.16} strokeWidth={40} />
          {share * run > 0 && (
            <circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={radius}
              fill="none"
              stroke={stage.palette.accent}
              strokeWidth={40}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={`${share * run} 1`}
            />
          )}
        </svg>
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: `'${stage.display}', sans-serif`,
            fontWeight: displayWeight(stage.display),
            fontSize: Math.min(fit.type, (RING_SIZE * 0.95) / Math.max(3, (element.value ?? "").length)),
            fontVariantNumeric: "tabular-nums",
            color: stage.palette.ink,
          }}
        >
          {counted(element.value ?? "", run)}
        </div>
      </div>
      <Caption text={element.label} size={fit.label} at={element.at + 8} stage={stage} align={align} />
    </div>
  );
}

function BarsBlock({ parts, stage, fit, arrive }: { parts: readonly GraphicPart[]; stage: Stage; fit: FittedElement; arrive?: GraphicArrival }) {
  const most = Math.max(1e-9, ...parts.map((part) => amount(part.value)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: PART_GAP * fit.boost, width: "100%" }}>
      {parts.map((part, index) => {
        const landing = arrive ? arrival(stage, arrive, part.at) : { opacity: settle(stage, part.at, 12) };
        const share = amount(part.value) / most;
        const grow = countShare(stage, part.at);
        return (
          <div key={index} style={{ height: fit.part, ...landing, fontFamily: `'${stage.body}', sans-serif`, fontWeight: 700, fontSize: fit.type, lineHeight: 1.2, color: stage.palette.ink }}>
            <div dir="auto" style={{ display: "flex", justifyContent: "space-between", gap: 24 }}>
              <span>{part.label}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", color: share === 1 ? stage.palette.accent : undefined }}>{counted(part.value ?? "", grow)}</span>
            </div>
            <div style={{ marginTop: 14 * fit.boost, height: 44 * fit.boost, borderRadius: 40, overflow: "hidden", background: `${stage.palette.ink}1f` }}>
              <div style={{ height: "100%", width: `${Math.max(3, share * 100) * grow}%`, borderRadius: 40, background: share === 1 ? stage.palette.accent : `${stage.palette.ink}8c` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListBlock({ parts, stage, fit, arrive }: { parts: readonly GraphicPart[]; stage: Stage; fit: FittedElement; arrive?: GraphicArrival }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: PART_GAP * fit.boost }}>
      {parts.map((part, index) => {
        const show = settle(stage, part.at, 16);
        const landing = arrive ? arrival(stage, arrive, part.at) : { opacity: show, transform: `translateX(${(1 - show) * -60}px)` };
        return (
          <div key={index} dir="auto" style={{ display: "flex", alignItems: "center", gap: 34 * fit.boost, minHeight: fit.part, ...landing }}>
            <div style={{ width: 76 * fit.boost, height: 76 * fit.boost, flexShrink: 0, borderRadius: 22 * fit.boost, display: "flex", alignItems: "center", justifyContent: "center", background: stage.palette.accent }}>
              <DrawnIcon name={part.icon ?? "check"} size={46 * fit.boost} at={part.at + 4} stage={stage} color={stage.palette.onAccent} weight={2.6} />
            </div>
            <span style={{ fontFamily: `'${stage.body}', sans-serif`, fontWeight: 700, fontSize: fit.type, lineHeight: 1.2, color: stage.palette.ink }}>
              {part.label}
              {part.value ? <span style={{ color: stage.palette.accent }}> {part.value}</span> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function CardsBlock({ parts, stage, fit, compare, arrive }: { parts: readonly GraphicPart[]; stage: Stage; fit: FittedElement; compare: boolean; arrive?: GraphicArrival }) {
  const { palette } = stage;
  return (
    <div style={{ display: "flex", flexDirection: fit.row ? "row" : "column", alignItems: "stretch", gap: fit.row ? 0 : PART_GAP * fit.boost, width: "100%" }}>
      {parts.map((part, index) => {
        const show = bounce(stage, part.at);
        const landing = arrive
          ? arrival(stage, arrive, part.at)
          : { opacity: Math.min(1, show * 1.5), transform: `translateY(${(1 - show) * 50}px) scale(${0.9 + 0.1 * show})` };
        const lit = compare && index === 1;
        const text = lit ? palette.onAccent : palette.ink;
        const next = parts[index + 1];
        const card: ReactNode = (
          <div
            key={`card-${index}`}
            dir="auto"
            style={{
              position: "relative",
              flex: fit.row ? 1 : undefined,
              minWidth: 0,
              minHeight: fit.part,
              boxSizing: "border-box",
              display: "flex",
              flexDirection: fit.row ? "column" : "row",
              alignItems: "center",
              justifyContent: fit.row ? "center" : "flex-start",
              gap: fit.row ? 14 : 32 * fit.boost,
              padding: fit.row ? CARD_PADDING : `${CARD_PADDING * 0.7 * fit.boost}px ${CARD_PADDING * fit.boost}px`,
              borderRadius: 34,
              background: lit ? palette.accent : `${palette.ink}17`,
              color: text,
              textAlign: fit.row ? "center" : "start",
              fontFamily: `'${stage.body}', sans-serif`,
              fontWeight: 700,
              fontSize: fit.type,
              lineHeight: 1.2,
              ...landing,
            }}
          >
            {part.icon ? (
              <div style={{ height: fit.row ? 106 : 88 * fit.boost, display: "flex", alignItems: "center", flexShrink: 0 }}>
                <DrawnIcon name={part.icon} size={fit.row ? 96 : 78 * fit.boost} at={part.at + 4} stage={stage} color={lit ? palette.onAccent : palette.accent} weight={2} />
              </div>
            ) : !compare && !fit.row ? (
              <div style={{ width: 78 * fit.boost, flexShrink: 0, textAlign: "center", fontFamily: `'${stage.display}', sans-serif`, fontSize: 64 * fit.boost, color: palette.accent }}>{index + 1}</div>
            ) : null}
            {part.value && fit.row ? (
              <div style={{ fontFamily: `'${stage.display}', sans-serif`, fontSize: 82, lineHeight: "86px", whiteSpace: "nowrap", color: lit ? palette.onAccent : palette.accent }}>{counted(part.value, countShare(stage, part.at))}</div>
            ) : null}
            <span>
              {part.label}
              {part.value && !fit.row ? <span style={{ color: palette.accent }}> {part.value}</span> : null}
            </span>
          </div>
        );
        if (!fit.row || !next) return card;
        // The arrow between two steps is drawn as the next one arrives. A comparison has only a gap.
        return [
          card,
          <div key={`link-${index}`} style={{ width: PART_GAP * 2.6, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {compare ? null : <DrawnIcon name="arrow-right" size={54} at={next.at} stage={stage} color={palette.accent} weight={2.6} />}
          </div>,
        ];
      })}
    </div>
  );
}

function Element({ element, fit, stage, align }: { element: GraphicElement; fit: FittedElement; stage: Stage; align: "center" | "flex-start" }) {
  switch (element.kind) {
    case "text":
      return <TextBlock element={element} fit={fit} stage={stage} align={align} />;
    case "icon":
      return <IconBlock element={element} fit={fit} stage={stage} align={align} />;
    case "number":
      return <NumberBlock element={element} fit={fit} stage={stage} align={align} />;
    case "ring":
      return <RingBlock element={element} fit={fit} stage={stage} align={align} />;
    case "bars":
      return <BarsBlock arrive={element.arrive} parts={element.parts ?? []} fit={fit} stage={stage} />;
    case "list":
      return <ListBlock arrive={element.arrive} parts={element.parts ?? []} fit={fit} stage={stage} />;
    case "steps":
    case "compare":
      return <CardsBlock arrive={element.arrive} parts={element.parts ?? []} fit={fit} stage={stage} compare={element.kind === "compare"} />;
  }
}

const WIDE = new Set<GraphicElement["kind"]>(["bars", "steps", "compare", "text"]);

/**
 * One designed scene: its background arrives over the last scene's, each element lands on its word,
 * and the screen clears just before the next scene. `start` skips into it, for a clip that was
 * split or trimmed in the editor, and `length` is how long the clip now runs.
 */
export function GraphicFrame({ graphic, start, length }: { graphic: Graphic; start: number; length: number }) {
  const frame = useCurrentFrame() + start;
  const { width, height, fps } = useVideoConfig();
  const palette = paletteFor(graphic.theme, graphic.tone);
  const stage: Stage = { frame, fps, palette, display: graphic.theme.display, body: graphic.theme.body };
  const box = safeBox({ width, height });
  const columns = fitScene(graphic.elements, graphic.layout, { width, height }, graphic.theme);
  const end = start + length;
  // The first half of a split scene runs straight into its second half, so only the real end clears.
  const clears = !graphic.last && end >= graphic.frames;
  const leave = clears ? interpolate(frame, [end - EXIT_FRAMES, end - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) }) : 0;
  const through = Math.min(1, frame / Math.max(1, Math.max(graphic.frames, end)));
  const zoom = graphic.camera === "push" ? 1 + 0.05 * through : graphic.camera === "pull" ? 1.07 - 0.07 * through : 1;
  const drift = graphic.camera === "drift" ? (through - 0.5) * width * 0.025 : 0;
  const effectAt = graphic.effectAt ?? 0;
  const jolt = graphic.effect === "shake" && frame >= effectAt ? Math.max(0, 1 - (frame - effectAt) / EFFECT_FRAMES.shake) * width * 0.022 : 0;
  const shaken = jolt > 0 ? `translate(${Math.sin(frame * 2.7) * jolt}px, ${Math.cos(frame * 3.4) * jolt}px) ` : "";
  const align = graphic.layout === "center" ? "center" : "flex-start";
  // A Hebrew or Arabic scene starts from the right as a whole, icons and bars included.
  const rtl = /[\u0590-\u08ff]/.test(graphicText(graphic));
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: palette.background }}>
      <Ground graphic={graphic} frame={frame} width={width} height={height} palette={palette}>
        <AbsoluteFill style={{ opacity: 1 - leave, transform: `${shaken}translateX(${drift}px) ${leaving(graphic.exit, leave, width, height)} scale(${zoom})` }}>
          {columns.map((column, index) => (
            <div
              key={index}
              style={{ position: "absolute", left: column.x, top: box.y, width: column.width, height: box.height, display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              <div
                dir={rtl ? "rtl" : "ltr"}
                style={{
                  width: column.width,
                  flexShrink: 0,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: align,
                  gap: STACK_GAP,
                  transform: column.scale < 1 ? `scale(${column.scale})` : undefined,
                  transformOrigin: align === "center" ? "50% 50%" : rtl ? "100% 50%" : "0 50%",
                }}
              >
                {column.elements.map(({ index: at, fit }) => {
                  const element = graphic.elements[at]!;
                  // Words and parts come in one by one, so only a single piece is moved as a whole.
                  const whole = element.arrive && !element.parts && !(element.kind === "text" && landsByWord(element.motion ?? "words"));
                  return (
                    <div key={at} style={{ width: WIDE.has(element.kind) ? "100%" : undefined, transform: idling(stage, element.idle, element.at) }}>
                      <div style={whole && element.arrive ? arrival(stage, element.arrive, element.at) : undefined}>
                        <Element element={element} fit={fit} stage={stage} align={align} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </AbsoluteFill>
        {graphic.effect && <Effect kind={graphic.effect} at={effectAt} frame={frame} palette={palette} accent={graphic.theme.accent} width={width} height={height} />}
      </Ground>
    </AbsoluteFill>
  );
}
