import type { ImageMotionKind } from "@/lib/editor/schema";

const HEAD = "M-9 0 H7 M1 -6 L8 0 L1 6";
const TURNED: Partial<Record<ImageMotionKind, number>> = { "pan-right": 0, "pan-down": 90, "pan-left": 180, "pan-up": 270 };
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** Arrows that say which way the camera goes, so that the moves can be told apart in a still picture. */
export const cameraArrows = (kind: ImageMotionKind) =>
  function CameraArrows() {
    const places =
      TURNED[kind] !== undefined
        ? [{ x: 80, y: 45, turn: TURNED[kind], size: 1.7 }]
        : CORNERS.map(([x, y]) => ({
            x: 80 + x * 48,
            y: 45 + y * 25,
            turn: (Math.atan2(y, x) * 180) / Math.PI + (kind === "zoom-in" ? 180 : 0),
            size: 1.1,
          }));
    return (
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {places.map(({ x, y, turn, size }) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
            <path d={HEAD} stroke="#14110a" strokeWidth={6} />
            <path d={HEAD} stroke="#fff" strokeWidth={3} />
          </g>
        ))}
      </g>
    );
  };
