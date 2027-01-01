import { useId, type CSSProperties, type ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import type { BlendMode, Transition } from "@/lib/editor/schema";
import { transitionFrame } from "@/lib/editor/transitions";

/** How far a clip has come in (`in`) or has left to go (`out`) at this frame. 1 is fully there. */
const progressAt = (frame: number, durationInFrames: number, transition: Transition, edge: "in" | "out") => {
  const length = Math.max(1, Math.min(transition.durationInFrames, durationInFrames));
  return Math.min(1, Math.max(0, (edge === "in" ? frame : durationInFrames - frame) / length));
};

export const blendStyle = (blend: BlendMode | undefined): CSSProperties =>
  blend ? { mixBlendMode: blend === "add" ? "plus-lighter" : blend } : {};

/** Draws a clip coming in and going out. `frame` counts from the clip's start. */
export function TransitionFrameBox({
  transitionIn,
  transitionOut,
  durationInFrames,
  frame,
  blend,
  children,
}: {
  transitionIn: Transition | null;
  transitionOut: Transition | null;
  durationInFrames: number;
  frame: number;
  blend?: BlendMode;
  children: ReactNode;
}) {
  const smearId = `smear-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const parts = [
    ...(transitionIn ? [transitionFrame(transitionIn, progressAt(frame, durationInFrames, transitionIn, "in"), "in", frame)] : []),
    ...(transitionOut ? [transitionFrame(transitionOut, progressAt(frame, durationInFrames, transitionOut, "out"), "out", frame)] : []),
  ];
  const joined = (key: "transform" | "filter") =>
    parts.map(({ style }) => style[key]).filter((value) => value && value !== "none").join(" ") || undefined;
  const last = <K extends "clipPath" | "maskImage">(key: K) => parts.map(({ style }) => style[key]).filter(Boolean).at(-1);
  const smear = parts.find((part) => part.smear && part.smear.x + part.smear.y > 0.5)?.smear;
  const filter = [smear ? `url(#${smearId})` : "", joined("filter") ?? ""].filter(Boolean).join(" ") || undefined;
  const mask = last("maskImage");

  return (
    <AbsoluteFill
      style={{
        opacity: parts.reduce((opacity, { style }) => opacity * Number(style.opacity ?? 1), 1),
        transform: joined("transform"),
        filter,
        clipPath: last("clipPath"),
        ...(mask ? { maskImage: mask, WebkitMaskImage: mask } : {}),
        ...blendStyle(blend),
      }}
    >
      {smear ? (
        <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
          <filter id={smearId} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation={`${smear.x} ${smear.y}`} edgeMode="duplicate" />
          </filter>
        </svg>
      ) : null}
      {children}
      {parts.map((part, index) => (part.overlay ? <AbsoluteFill key={index} style={part.overlay} /> : null))}
    </AbsoluteFill>
  );
}

export function ItemTransition(props: {
  transitionIn: Transition | null;
  transitionOut: Transition | null;
  durationInFrames: number;
  blend?: BlendMode;
  children: ReactNode;
}) {
  const frame = useCurrentFrame();
  return <TransitionFrameBox {...props} frame={frame} />;
}
