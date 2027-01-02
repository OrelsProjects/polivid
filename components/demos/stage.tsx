import { useId, type CSSProperties } from "react";
import { GradeFilter } from "@/components/editor/composition/grade-filter";
import { FinishLayers } from "@/components/editor/composition/finish-layers";
import { ease } from "@/lib/editor/animate";
import { effectStyle, gradeOf } from "@/lib/editor/effects";
import type { Transition } from "@/lib/editor/schema";
import { transitionFrame } from "@/lib/editor/transitions";
import { FPS } from "@/lib/video/schema";
import { TRIM_MOVES, type Block, type Film, type Framing, type Shot, type Trim } from "./film";
import { HIGH, SCENES, WIDE, type SceneId } from "./scenes";

const FILL: CSSProperties = { position: "absolute", inset: 0 };
const WHOLE: Framing = { x: WIDE / 2, y: HIGH / 2, scale: 1 };
/** The blurs are made for a finished frame this wide, and the demo is far smaller. */
const FINISHED_WIDTH = 1920;

const smaller = (filter: string, by: number) => filter.replace(/blur\(([\d.]+)px\)/g, (_, size: string) => `blur(${(Number(size) * by).toFixed(2)}px)`);

/** The camera's view as an SVG view box that never shows past the edge of the scene. */
const viewBoxOf = ({ x, y, scale }: Framing) => {
  const width = WIDE / Math.max(1, scale);
  const height = HIGH / Math.max(1, scale);
  const left = Math.min(WIDE - width, Math.max(0, x - width / 2));
  const top = Math.min(HIGH - height, Math.max(0, y - height / 2));
  return `${left.toFixed(2)} ${top.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)}`;
};

function Picture({ scene, t, frame = WHOLE }: { scene: SceneId; t: number; frame?: Framing }) {
  const id = `sky-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox={viewBoxOf(frame)} preserveAspectRatio="xMidYMid slice" style={{ ...FILL, width: "100%", height: "100%", display: "block" }} aria-hidden>
      {SCENES[scene](t, id)}
    </svg>
  );
}

const progressOf = (transition: Transition, passed: number) => Math.min(1, Math.max(0, (passed * FPS) / transition.durationInFrames));

/** One shot at this moment, drawn with the editor's own transitions and effects. */
function ShotLayer({ shot, t, width }: { shot: Shot; t: number; width: number }) {
  const key = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const local = t - shot.from;
  const frame = Math.floor(local * FPS);
  const small = width / FINISHED_WIDTH;
  const effects = typeof shot.effects === "function" ? shot.effects(local) : shot.effects;
  const grade = gradeOf(effects);
  const treated = effectStyle(effects, frame, small, grade ? `grade-${key}` : undefined);
  const parts = [
    ...(shot.in ? [transitionFrame(shot.in, progressOf(shot.in, local), "in", frame)] : []),
    ...(shot.out ? [transitionFrame(shot.out, progressOf(shot.out, shot.to - t), "out", frame)] : []),
  ];
  const styles = parts.map((part) => part.style);
  const joined = (name: "transform" | "filter") => styles.map((style) => style[name]).filter(Boolean).join(" ");
  const smear = parts.find((part) => part.smear)?.smear;
  const filter = [smear ? `url(#smear-${key})` : "", smaller(joined("filter"), small)].filter(Boolean).join(" ");
  const mask = styles.map((style) => style.maskImage).filter(Boolean).at(-1);
  const opacity = typeof shot.opacity === "function" ? shot.opacity(local) : (shot.opacity ?? 1);
  const region = shot.region;
  return (
    <div
      style={{
        ...FILL,
        ...(region ? { inset: "auto", left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%`, borderRadius: region.radius, boxShadow: region.radius ? "0 0 0 2px #fff" : undefined } : {}),
        overflow: region ? "hidden" : undefined,
        opacity: styles.reduce((all, style) => all * Number(style.opacity ?? 1), opacity),
        transform: joined("transform") || undefined,
        filter: filter || undefined,
        clipPath: styles.map((style) => style.clipPath).filter(Boolean).at(-1),
        maskImage: mask,
        WebkitMaskImage: mask,
        mixBlendMode: shot.blend === "add" ? "plus-lighter" : shot.blend,
      }}
    >
      {smear ? (
        <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden>
          <filter id={`smear-${key}`} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation={`${smear.x * small} ${smear.y * small}`} edgeMode="duplicate" />
          </filter>
        </svg>
      ) : null}
      {grade ? <GradeFilter id={`grade-${key}`} grade={grade} /> : null}
      <div style={treated ?? FILL}>
        <Picture
          scene={typeof shot.scene === "function" ? shot.scene(local) : shot.scene}
          t={shot.at ? shot.at(local) : local}
          frame={typeof shot.frame === "function" ? shot.frame(local) : shot.frame}
        />
      </div>
      {parts.map((part, index) => (part.overlay ? <div key={index} style={{ ...FILL, ...part.overlay }} /> : null))}
    </div>
  );
}

/** The clips of a trim at this moment, on their way from before to after. */
export const blocksAt = ({ before, after }: Trim, t: number): (Block & { opacity: number })[] => {
  const moved = ease("ease-in-out", (t - TRIM_MOVES[0]) / (TRIM_MOVES[1] - TRIM_MOVES[0]));
  const between = (from: number, to: number) => from + (to - from) * moved;
  const all = [...before, ...after.filter((block) => !before.some(({ id }) => id === block.id))];
  return all.flatMap((block) => {
    const old = before.find(({ id }) => id === block.id);
    const now = after.find(({ id }) => id === block.id);
    if (!old || !now) {
      const opacity = old ? 1 - moved : moved;
      return opacity > 0 ? [{ ...block, opacity }] : [];
    }
    return [{ ...now, from: between(old.from, now.from), to: between(old.to, now.to), start: between(old.start, now.start), opacity: 1 }];
  });
};

/** The space after a clip that still reads as a cut, and not as an empty gap. */
const SMALL_GAP = 0.3;

/** The last frame before a cut beside the first frame after it, as in an editor's trim view. */
function TwoUp({ trim, t }: { trim: Trim; t: number }) {
  const blocks = blocksAt(trim, t).sort((one, other) => one.from - other.from);
  const first = blocks.find(({ id }) => id === trim.watch) ?? blocks[0]!;
  const next = blocks.find((block) => block.from > first.from);
  const sides = [
    <Picture key="out" scene={first.scene} t={first.start + first.to - first.from} />,
    // Black where the video shows nothing, and no second side where it ends.
    ...(next ? [next.from - first.to > SMALL_GAP ? null : <Picture key="in" scene={next.scene} t={next.start} />] : []),
  ];
  return (
    <div style={{ ...FILL, display: "grid", gridAutoFlow: "column", gridAutoColumns: "1fr", gap: 2, background: "#000" }}>
      {sides.map((side, index) => <div key={index} style={{ position: "relative", overflow: "hidden" }}>{side}</div>)}
    </div>
  );
}

/** What stands for a demo that isn't playing. */
export function Poster({ film, width }: { film: Film; width: number }) {
  if (!film.panes) return <Stage film={film} t={film.poster} width={width} />;
  return (
    <div style={{ ...FILL, display: "grid", gridAutoFlow: "column", gridAutoColumns: "1fr", gap: 2, background: "#000" }}>
      {film.panes.map((t) => (
        <div key={t} style={{ position: "relative", overflow: "hidden" }}>
          <div style={{ position: "absolute", top: 0, left: "50%", height: "100%", aspectRatio: "16 / 9", transform: "translateX(-50%)" }}>
            <Stage film={film} t={t} width={width} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** One moment of a demo. `width` is about how wide it is shown, in pixels. */
export function Stage({ film, t, width }: { film: Film; t: number; width: number }) {
  return (
    <div style={{ ...FILL, overflow: "hidden", background: "#000", isolation: "isolate" }}>
      {film.trim ? (
        <TwoUp trim={film.trim} t={t} />
      ) : (
        film.shots.map((shot, index) => (t >= shot.from && t < shot.to ? <ShotLayer key={index} shot={shot} t={t} width={width} /> : null))
      )}
      {film.finish ? (
        // Grain has a size of its own, and the demo is smaller than a finished frame.
        <div style={{ position: "absolute", width: "250%", height: "250%", transform: "scale(0.4)", transformOrigin: "0 0" }}>
          <FinishLayers finish={film.finish} format="16:9" frame={Math.floor(t * FPS)} />
        </div>
      ) : null}
      {film.over ? (
        <svg viewBox={`0 0 ${WIDE} ${HIGH}`} style={{ ...FILL, width: "100%", height: "100%" }} aria-hidden>
          {film.over(t)}
        </svg>
      ) : null}
    </div>
  );
}
