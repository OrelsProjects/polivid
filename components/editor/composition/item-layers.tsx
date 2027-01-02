import { useState, type CSSProperties, type ReactNode } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Freeze,
  Html5Video,
  Img,
  OffthreadVideo,
  Sequence,
  getRemotionEnvironment,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { SceneFrame } from "@/components/video/composition";
import { GraphicFrame } from "@/components/video/graphic";
import { SketchFrame } from "@/components/video/sketch";
import { CaptionText } from "./caption-text";
import { MediaBox } from "./media-box";
import { useSteadySrc } from "./steady-src";
import { animatedAt, levelAt } from "@/lib/editor/animate";
import { averageSpeed, isRemapped, isSilencedByTiming, sourceFrameAt } from "@/lib/editor/clip-time";
import { vignetteStyle } from "@/lib/editor/effects";
import { coverFrame } from "@/lib/editor/framing";
import { focusPosition, regionBoxStyle, textBoxStyle } from "@/lib/editor/layout-box";
import type {
  Asset,
  AudioItem,
  ImageItem,
  ImageMotion,
  SceneItem,
  TextItem,
  Transform,
  VideoItem,
} from "@/lib/editor/schema";

const transformStyle = (transform: Transform, opacity: number) => ({
  position: "absolute" as const,
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  opacity,
  transform: `translate(${transform.x}%, ${transform.y}%) scale(${transform.scale}) rotate(${transform.rotation}deg)`,
});

/** Puts a layer inside its region box, or leaves it full-frame when it has none. */
function InRegion({ box, children }: { box: ReturnType<typeof regionBoxStyle>; children: ReactNode }) {
  return box ? <div style={box}>{children}</div> : <>{children}</>;
}

/** Turns a clip's sound up and down over its length. Two of these overlapped keep the loudness steady. */
const videoGain = (item: VideoItem) => (frame: number) => {
  const edge = (value: number) => Math.sin((Math.min(1, Math.max(0, value)) * Math.PI) / 2);
  let gain = item.volume * levelAt(item.levels, frame);
  if (item.fadeIn) gain *= edge(frame / item.fadeIn);
  if (item.fadeOut) gain *= edge((item.durationInFrames - frame) / item.fadeOut);
  return gain;
};

export function VideoLayer({
  item,
  asset,
  src: latestSrc,
  muted,
}: {
  item: VideoItem;
  asset: Asset | null;
  src: string | null;
  muted: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = useSteadySrc(asset?.id, latestSrc);
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (!src || failed) {
    return (
      <AbsoluteFill style={{ background: "#111", color: "#fff", alignItems: "center", justifyContent: "center" }}>
        {failed ? "This clip isn't playable." : (asset?.name ?? "Missing clip")}
      </AbsoluteFill>
    );
  }
  const silent = muted || isSilencedByTiming(item);
  const shaped = Boolean(item.fadeIn || item.fadeOut || item.levels?.length);
  const media = {
    src,
    trimBefore: item.trimStart,
    volume: silent ? 0 : shaped ? videoGain(item) : item.volume,
    muted: silent,
    onError: () => setFailed(true),
  };
  const play = (props: Partial<typeof media> & { playbackRate?: number; style: CSSProperties }) =>
    getRemotionEnvironment().isPlayer ? <Html5Video {...media} {...props} /> : <OffthreadVideo {...media} {...props} />;
  const draw = (placed: CSSProperties) => {
    if (item.freeze) return <Freeze frame={0}>{play({ style: placed })}</Freeze>;
    if (isRemapped(item)) {
      // Every frame is its own moment of the file, which no single playback rate can give.
      return (
        <Sequence from={frame} layout="none">
          {play({ style: placed, trimBefore: Math.round(sourceFrameAt(item, frame)) })}
        </Sequence>
      );
    }
    const speed = averageSpeed(item);
    return play(speed === 1 ? { style: placed } : { style: placed, playbackRate: speed });
  };
  const { transform, opacity } = animatedAt(item, frame);
  const style = {
    width: "100%",
    height: "100%",
    objectFit: item.transform.fit,
    // Set only when the clip has them, so older clips draw exactly as before.
    ...(item.focus ? { objectPosition: focusPosition(item.focus), transformOrigin: focusPosition(item.focus) } : {}),
    ...(item.motion
      ? { transform: imageMotionTransform(item.motion, frame / Math.max(1, item.durationInFrames - 1)) }
      : {}),
  };
  const vignette = vignetteStyle(item.effects, opacity);
  // In a region, the clip covers its box instead of the frame. The transform is relative to that box.
  const layer = { ...transformStyle(coverFrame(transform), opacity), ...(item.focus ? { transformOrigin: focusPosition(item.focus) } : {}) };
  return (
    <InRegion box={regionBoxStyle(item, { width, height })}>
      <AbsoluteFill style={layer}>
        <MediaBox item={item} asset={asset} frame={{ width, height }} localFrame={frame} style={style}>
          {draw}
        </MediaBox>
      </AbsoluteFill>
      {vignette ? <div style={vignette} /> : null}
    </InRegion>
  );
}

/**
 * Where a moving still sits at `progress` (0 at its first frame, 1 at its last).
 * Pans stay zoomed in by the travel distance, so the edge of the picture never shows.
 */
export const imageMotionTransform = (motion: ImageMotion | undefined, progress: number) => {
  if (!motion || motion.amount <= 0) return "none";
  const t = Math.min(1, Math.max(0, progress));
  const { kind, amount } = motion;
  if (kind === "zoom-in") return `scale(${1 + amount * t})`;
  if (kind === "zoom-out") return `scale(${1 + amount * (1 - t)})`;
  const travel = amount * 50 * (1 - 2 * t);
  const shift =
    kind === "pan-left"
      ? `translateX(${travel}%)`
      : kind === "pan-right"
        ? `translateX(${-travel}%)`
        : kind === "pan-up"
          ? `translateY(${travel}%)`
          : `translateY(${-travel}%)`;
  return `${shift} scale(${1 + amount})`;
};

export function ImageLayer({ item, asset, src }: { item: ImageItem; asset: Asset | null; src: string | null }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (!src) {
    return (
      <AbsoluteFill style={{ background: "#222", color: "#fff", alignItems: "center", justifyContent: "center" }}>
        {asset?.name ?? "Missing picture"}
      </AbsoluteFill>
    );
  }
  const focus = focusPosition(item.focus);
  // On a picture smaller than the frame the corners are the picture's own, not the frame's.
  const { transform, opacity } = animatedAt(item, frame);
  const inset = transform.scale < 1;
  const vignette = vignetteStyle(item.effects, inset ? 1 : opacity);
  return (
    <InRegion box={regionBoxStyle(item, { width, height })}>
      <AbsoluteFill style={{ ...transformStyle(transform, opacity), overflow: "hidden", ...(focus ? { transformOrigin: focus } : {}) }}>
        <MediaBox
          item={item}
          asset={asset}
          frame={{ width, height }}
          localFrame={frame}
          style={{
            width: "100%",
            height: "100%",
            objectFit: item.transform.fit,
            ...(focus ? { objectPosition: focus, transformOrigin: focus } : {}),
            transform: imageMotionTransform(item.motion, frame / Math.max(1, item.durationInFrames - 1)),
          }}
        >
          {(placed) => <Img src={src} style={placed} />}
        </MediaBox>
        {vignette && inset ? <div style={vignette} /> : null}
      </AbsoluteFill>
      {vignette && !inset ? <div style={vignette} /> : null}
    </InRegion>
  );
}

/** The page a sketch card is drawn at, then scaled into its box, so it reads the same at any size. */
const SKETCH_PAGE_WIDTH = 1200;
/** A sketch card's paper and its pencil edge. */
const SKETCH_CARD_PAPER = "#FBF7EE";
const SKETCH_CARD_EDGE = "#1F2937";

export function SceneLayer({ item }: { item: SceneItem }) {
  const { width, height } = useVideoConfig();
  if (item.graphic) return <GraphicFrame graphic={item.graphic} start={item.trimStart} length={item.durationInFrames} />;
  if (item.sketch && item.region) {
    // A paper card over the video: the page is laid out wide and scaled down into the card.
    const box = regionBoxStyle(item, { width, height });
    const boxWidth = (item.region.w / 100) * width;
    const boxHeight = (item.region.h / 100) * height;
    const scale = boxWidth / SKETCH_PAGE_WIDTH;
    return (
      <div style={{ ...box, background: SKETCH_CARD_PAPER, border: `6px solid ${SKETCH_CARD_EDGE}` }}>
        <div style={{ position: "absolute", left: 0, top: 0, width: SKETCH_PAGE_WIDTH, height: boxHeight / scale, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
          <SketchFrame sketch={item.sketch} vertical={false} padding="36px 50px" />
        </div>
      </div>
    );
  }
  if (item.sketch) return <SketchFrame sketch={item.sketch} vertical={height > width} />;
  return (
    <AbsoluteFill>
      <SceneFrame scene={item.scene} facts={item.facts} quotes={item.quotes} vertical={height > width} />
    </AbsoluteFill>
  );
}

export function TextLayer({ item }: { item: TextItem }) {
  return <TextAtFrame item={item} frame={useCurrentFrame()} />;
}

/** A text clip at one frame of it: its position, its way in and out, and its words. */
export function TextAtFrame({ item, frame }: { item: TextItem; frame: number }) {
  const inLen = item.animationIn.durationInFrames;
  const outLen = item.animationOut.durationInFrames;
  const coming = item.animationIn.type;
  const going = item.animationOut.type;
  const incoming = coming === "none" || inLen <= 0 ? 1 : Math.min(1, Math.max(0, frame / inLen));
  const outgoing = going === "none" || outLen <= 0 ? 1 : Math.min(1, Math.max(0, (item.durationInFrames - frame) / outLen));
  const slide = coming === "slide" ? (1 - incoming) * 40 : going === "slide" ? (1 - outgoing) * -40 : 0;
  // Pop grows in from 60% with a small overshoot, and shrinks away the same way.
  const popIn = coming === "pop" ? popScale(frame, inLen) : 1;
  const popOut = going === "pop" ? popScale(item.durationInFrames - frame, outLen) : 1;
  const entry = textEdge(coming, incoming);
  const exit = textEdge(going, outgoing);
  const scale = popIn * popOut * entry.scale * exit.scale;
  const blur = entry.blur + exit.blur;
  const shown = Math.min(entry.shown, exit.shown);
  const spacing = entry.spacing + exit.spacing;
  const typed = coming === "typewriter" ? incoming : 1;
  const { transform, opacity: animated } = animatedAt(item, frame);
  const opacity =
    animated *
    (coming === "pop" || going === "pop"
      ? Math.min(coming === "pop" ? Math.min(1, incoming * 2) : entry.opacity, going === "pop" ? Math.min(1, outgoing * 2) : exit.opacity)
      : entry.opacity * exit.opacity);
  const lift = slide + entry.lift - exit.lift;

  return (
    <AbsoluteFill style={transformStyle(transform, opacity)}>
      <div
        style={{
          ...textBoxStyle(item.style),
          transform: scale === 1 ? `translateY(${lift}px)` : `translateY(${lift}px) scale(${scale})`,
          ...(blur > 0 ? { filter: `blur(${blur}px)` } : {}),
          ...(shown < 1 ? { clipPath: `inset(-10% ${(1 - shown) * 100}% -10% 0)` } : {}),
          ...(spacing ? { letterSpacing: (item.style.letterSpacing ?? 0) + spacing } : {}),
        }}
      >
        {typed < 1 ? <TypedText text={item.text} share={typed} /> : <CaptionText item={item} frame={frame} />}
      </div>
    </AbsoluteFill>
  );
}

/** What a text animation does at `progress`, 0 gone to 1 in place. Slide and pop are worked out on their own. */
const textEdge = (type: TextItem["animationIn"]["type"], progress: number) => {
  const still = { opacity: 1, scale: 1, blur: 0, shown: 1, spacing: 0, lift: 0 };
  const left = 1 - progress;
  const settled = 1 - left ** 3;
  switch (type) {
    case "fade":
    case "slide":
      return { ...still, opacity: progress };
    case "rise":
      return { ...still, opacity: progress, lift: (1 - settled) * 90 };
    case "zoom":
      return { ...still, opacity: progress, scale: 1 + (1 - settled) * 0.5 };
    case "blur":
      return { ...still, opacity: progress, blur: (1 - settled) * 24 };
    case "reveal":
      return { ...still, shown: settled };
    case "tracking":
      return { ...still, opacity: progress, spacing: (1 - settled) * 22 };
    default:
      return still;
  }
};

/** The first part of the text. The rest keeps its place, so nothing shifts as it is typed. */
function TypedText({ text, share }: { text: string; share: number }) {
  const letters = [...text];
  const count = Math.floor(letters.length * share);
  return (
    <>
      {letters.slice(0, count).join("")}
      <span style={{ opacity: 0 }}>{letters.slice(count).join("")}</span>
    </>
  );
}

const popScale = (frame: number, length: number) =>
  length <= 0
    ? 1
    : interpolate(frame, [0, length], [0.6, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.out(Easing.back(2)),
      });

export function AudioLayer({ item, src, muted }: { item: AudioItem; src: string | null; muted: boolean }) {
  if (!src || muted) return null;
  return (
    <Audio
      src={src}
      trimBefore={item.trimStart}
      {...(item.speed && item.speed !== 1 ? { playbackRate: item.speed } : {})}
      volume={(frame) => {
        let volume = item.volume * levelAt(item.levels, frame);
        if (item.fadeIn > 0 && frame < item.fadeIn) volume *= frame / item.fadeIn;
        if (item.fadeOut > 0 && frame > item.durationInFrames - item.fadeOut) {
          volume *= Math.max(0, (item.durationInFrames - frame) / item.fadeOut);
        }
        return volume;
      }}
    />
  );
}
