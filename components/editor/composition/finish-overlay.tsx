import type { CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import type { Finish } from "@/lib/editor/schema";
import { dimensionsFor, type VideoFormat } from "@/lib/video/schema";

/** One tile of noise, drawn once by the browser and moved about, so it costs next to nothing per frame. */
const GRAIN_TILE = 256;
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${GRAIN_TILE}' height='${GRAIN_TILE}'><filter id='n' x='0' y='0' width='1' height='1'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/><feComponentTransfer><feFuncR type='linear' slope='2.6' intercept='-0.8'/><feFuncG type='linear' slope='2.6' intercept='-0.8'/><feFuncB type='linear' slope='2.6' intercept='-0.8'/><feFuncA type='linear' slope='0' intercept='1'/></feComponentTransfer></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
)}")`;

/** The height or width of each black bar, in percent of the frame. Null when the picture already has that shape. */
export const letterboxBars = (ratio: number | undefined, format: VideoFormat): { side: "top" | "side"; percent: number } | null => {
  if (!ratio) return null;
  const { width, height } = dimensionsFor(format);
  const frame = width / height;
  const percent = ratio > frame ? (1 - frame / ratio) * 50 : (1 - ratio / frame) * 50;
  return percent < 0.1 ? null : { side: ratio > frame ? "top" : "side", percent: Number(percent.toFixed(3)) };
};

/** Grain and black bars at this frame. */
export function FinishLayers({ finish, format, frame }: { finish: Finish | undefined; format: VideoFormat; frame: number }) {
  if (!finish) return null;
  const bars = letterboxBars(finish.letterbox, format);
  const bar = (edge: "top" | "bottom" | "left" | "right"): CSSProperties =>
    edge === "top" || edge === "bottom"
      ? { position: "absolute", left: 0, right: 0, [edge]: 0, height: `${bars!.percent}%`, background: "#000" }
      : { position: "absolute", top: 0, bottom: 0, [edge]: 0, width: `${bars!.percent}%`, background: "#000" };
  // New grain 15 times a second, which reads as film and not as static.
  const step = Math.floor(frame / 2);
  return (
    <>
      {finish.grain ? (
        <AbsoluteFill
          style={{
            backgroundImage: GRAIN,
            backgroundSize: `${GRAIN_TILE * 1.6}px`,
            backgroundPosition: `${(step * 137) % 409}px ${(step * 251) % 409}px`,
            mixBlendMode: "overlay",
            opacity: (finish.grain / 100) * 0.6,
            pointerEvents: "none",
          }}
        />
      ) : null}
      {bars ? (
        <>
          <div style={bar(bars.side === "top" ? "top" : "left")} />
          <div style={bar(bars.side === "top" ? "bottom" : "right")} />
        </>
      ) : null}
    </>
  );
}

export function FinishOverlay(props: { finish: Finish | undefined; format: VideoFormat }) {
  const frame = useCurrentFrame();
  return <FinishLayers {...props} frame={frame} />;
}
