import { levelOf, type Film, type Shot, type Tone } from "./film";
import { blocksAt } from "./stage";

const TONES: Record<Tone, string> = { a: "#f5b43c", b: "#7ea4ff", c: "#6fd9a8", d: "#c3b2ff", plain: "#b8b8b8" };
const ROW = 24;

/** Steady, uneven bars, so a sound looks the same each time it is drawn. */
const barHeight = (at: number) => 0.35 + 0.65 * Math.abs(Math.sin(at * 41.3) * Math.cos(at * 17.9 + 0.6));

function Clip({ from, to, seconds, row, tone, label, labelFrom = from, opacity = 1, children }: { from: number; to: number; seconds: number; row: number; tone: Tone; label: string; labelFrom?: number; opacity?: number; children?: React.ReactNode }) {
  return (
    <div
      className="absolute flex items-center overflow-hidden rounded-[5px] border border-background px-1"
      style={{ left: `${(from / seconds) * 100}%`, width: `${((to - from) / seconds) * 100}%`, top: row * (ROW + 2), height: ROW, background: TONES[tone], opacity }}
    >
      {children}
      {/* On its own ground, so a sound's bars don't run through the letters. */}
      <span className="relative truncate rounded-sm px-0.5 text-xs leading-none font-semibold text-[#14110a]" style={{ marginLeft: `${((labelFrom - from) / (to - from)) * 100}%`, background: TONES[tone] }}>
        {label}
      </span>
    </div>
  );
}

/** The film's clips and sounds on a small timeline, with the moment that shows, or none. */
export function TimelineStrip({ film, t }: { film: Film; t: number | null }) {
  const { seconds, trim, shots, sounds = [], words = [] } = film;
  const named = trim ? [] : shots.filter((shot) => shot.label);
  /** The clip on the same track that is still on screen when this one comes in. */
  const earlierThan = (shot: Shot) => named.find((other) => other !== shot && (other.lane ?? 0) === (shot.lane ?? 0) && other.from < shot.from && other.to > shot.from + 0.01);
  const top = Math.max(0, ...named.map((shot) => shot.lane ?? 0)) + (words.length ? 1 : 0);
  const rows = top + 1 + (sounds.length ? Math.max(...sounds.map((sound) => sound.lane ?? 0)) + 1 : 0);
  return (
    <div className="relative" style={{ height: rows * (ROW + 2) - 2 }} aria-hidden>
      {trim
        ? blocksAt(trim, t ?? film.poster).map((block) => <Clip key={block.id} {...block} seconds={seconds} row={0} label={block.id.toUpperCase()} />)
        : null}
      {words.map((word) => <Clip key={word.from} {...word} seconds={seconds} row={0} tone="plain" />)}
      {named.map((shot, index) => <Clip key={index} from={shot.from} to={Math.min(shot.to, seconds)} seconds={seconds} row={top - (shot.lane ?? 0)} tone={shot.tone} label={shot.label} labelFrom={earlierThan(shot)?.to} />)}
      {named.map((shot, index) => {
        const earlier = earlierThan(shot);
        return earlier ? (
          <div
            key={index}
            className="absolute rounded-[5px]"
            style={{
              left: `${(shot.from / seconds) * 100}%`,
              width: `${((earlier.to - shot.from) / seconds) * 100}%`,
              top: (top - (shot.lane ?? 0)) * (ROW + 2),
              height: ROW,
              background: `repeating-linear-gradient(115deg, ${TONES[earlier.tone]} 0 4px, ${TONES[shot.tone]} 4px 8px)`,
            }}
          />
        ) : null;
      })}
      {sounds.map((sound, index) => {
        const long = sound.to - sound.from;
        const count = Math.max(4, Math.round(long / 0.06));
        return (
          <Clip key={index} from={sound.from} to={Math.min(sound.to, seconds)} seconds={seconds} row={top + 1 + (sound.lane ?? 0)} tone={sound.tone} label={sound.label}>
            <svg viewBox={`0 0 ${count} 20`} preserveAspectRatio="none" className="absolute inset-0 size-full">
              {Array.from({ length: count }, (_, bar) => {
                const at = sound.from + (bar / count) * long;
                const hit = sound.hits?.some((moment) => at >= moment && at < moment + 0.1);
                const height = Math.min(19, (hit ? 1.1 : barHeight(at) * (sound.hits ? 0.45 : 1)) * levelOf(sound, at) * 18);
                return <rect key={bar} x={bar + 0.2} y={20 - height} width={0.6} height={height} fill="#000" opacity={hit ? 0.55 : 0.24} />;
              })}
            </svg>
          </Clip>
        );
      })}
      {trim || t === null ? null : <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground shadow-[0_0_0_1px_var(--background)]" style={{ left: `${(Math.min(t, seconds) / seconds) * 100}%` }} />}
    </div>
  );
}
