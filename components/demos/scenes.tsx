/**
 * The places and people that the demos film. Each scene is a 160 by 90 drawing of one moment, `t`
 * seconds into its footage, so it can be played slower, backwards or held like a real clip.
 */
import type { ReactNode } from "react";

export const WIDE = 160;
export const HIGH = 90;

const SKIN = { a: "#e8a87c", b: "#8d5a3c" } as const;
const HAIR = { a: "#3b2320", b: "#17131f" } as const;
const COAT = { a: "#d9482b", b: "#3f7fe0" } as const;

export type PersonId = "a" | "b";
type Mood = "calm" | "glad" | "shock" | "sad";

const wave = (t: number, speed: number, low: number, high: number) => low + ((Math.sin(t * speed) + 1) / 2) * (high - low);

/** Someone from the chest up. `way` is the side they look toward: 1 is right, -1 is left, 0 is at us. */
function Bust({ who, x = 80, y = 46, size = 1, way = 1, mood = "calm", talking = false, t }: { who: PersonId; x?: number; y?: number; size?: number; way?: number; mood?: Mood; talking?: boolean; t: number }) {
  const sway = Math.sin(t * 1.6) * 0.5;
  const mouth = talking ? wave(t, 15, 0.6, 3.4) : mood === "shock" ? 4 : 0;
  const open = mood === "shock" ? 1.5 : t % 2.6 > 2.5 ? 0.15 : 1;
  const look = way * 5;
  return (
    <g transform={`translate(${x + sway} ${y}) scale(${size})`}>
      <path d="M-31 50 C-31 27 -17 21 0 21 C17 21 31 27 31 50 Z" fill={COAT[who]} />
      <path d="M-8 21 L0 32 L8 21 Z" fill="#fff" opacity={0.85} />
      <rect x={-6} y={9} width={12} height={15} rx={5} fill={SKIN[who]} />
      <rect x={-6} y={13} width={12} height={4} fill="#000" opacity={0.14} />
      <ellipse cx={0} cy={-3} rx={15.5} ry={18} fill={SKIN[who]} />
      {who === "a" ? (
        <path d="M-17 2 C-21 -22 -8 -27 2 -25 C14 -25 20 -14 17 2 C15 -5 13 -10 10 -13 C0 -9 -9 -10 -13 -12 C-15 -8 -16 -3 -17 2 Z" fill={HAIR.a} />
      ) : (
        <path d="M-16 -4 C-18 -24 -7 -27 0 -27 C9 -27 18 -23 16 -4 C14 -12 10 -16 0 -16 C-10 -16 -14 -12 -16 -4 Z" fill={HAIR.b} />
      )}
      <g transform={`translate(${look} 0)`}>
        <ellipse cx={-5.5} cy={-3} rx={1.7} ry={2.1 * open} fill="#1b1216" />
        <ellipse cx={5.5} cy={-3} rx={1.7} ry={2.1 * open} fill="#1b1216" />
        <path
          d={mood === "sad" ? "M-8 -7 L-3.5 -9 M8 -7 L3.5 -9" : mood === "shock" ? "M-8 -11 L-3.5 -11.6 M8 -11 L3.5 -11.6" : "M-8 -8 L-3.5 -8.4 M8 -8 L3.5 -8.4"}
          stroke={HAIR[who]}
          strokeWidth={1.4}
          strokeLinecap="round"
        />
        <path d={`M${way * 1.5} -1 l${way || 0.6} 4`} stroke="#000" strokeOpacity={0.28} strokeWidth={1.3} strokeLinecap="round" fill="none" />
        {mouth > 0 ? (
          <ellipse cx={0} cy={7.5} rx={3} ry={mouth} fill="#5a1d1d" />
        ) : (
          <path d={mood === "glad" ? "M-5 6 Q0 11.5 5 6" : mood === "sad" ? "M-4 9 Q0 5.5 4 9" : "M-3.5 7.4 L3.5 7.4"} stroke="#5a1d1d" strokeWidth={1.6} strokeLinecap="round" fill="none" />
        )}
      </g>
    </g>
  );
}

/** Someone at full length. `stride` turns the legs; `way` is where they face. */
export function Walker({ who, x, y, size = 1, stride = 0, way = 1, lift = 0 }: { who: PersonId; x: number; y: number; size?: number; stride?: number; way?: 1 | -1; lift?: number }) {
  const swing = Math.sin(stride) * 7;
  return (
    <g transform={`translate(${x} ${y - lift}) scale(${size * way} ${size})`} strokeLinecap="round" strokeLinejoin="round">
      <path d={`M0 -15 L${-swing} 0`} stroke="#241d2b" strokeWidth={4.2} />
      <path d={`M0 -15 L${swing} 0`} stroke="#3a3044" strokeWidth={4.2} />
      <path d={`M0 -29 L${swing * 0.8} -18`} stroke={SKIN[who]} strokeWidth={3} />
      <rect x={-5} y={-32} width={10} height={18} rx={4.5} fill={COAT[who]} />
      <path d={`M0 -28 L${-swing * 0.8} -18`} stroke={COAT[who]} strokeWidth={3.4} />
      <circle cx={0.6} cy={-38} r={5.4} fill={SKIN[who]} />
      <path d="M-4.6 -36.5 C-6.6 -43 -1 -45.4 3 -43.4 C1 -41.6 -2.6 -41 -4.6 -36.5 Z" fill={HAIR[who]} stroke={HAIR[who]} strokeWidth={1.4} />
    </g>
  );
}

const Sky = ({ from, to, id }: { from: string; to: string; id: string }) => (
  <>
    <linearGradient id={id} x1={0} y1={0} x2={0} y2={1}>
      <stop offset={0} stopColor={from} />
      <stop offset={1} stopColor={to} />
    </linearGradient>
    <rect width={WIDE} height={HIGH} fill={`url(#${id})`} />
  </>
);

const TOWERS = [
  [4, 34, 18],
  [25, 22, 15],
  [43, 42, 20],
  [66, 16, 17],
  [86, 32, 22],
  [111, 12, 16],
  [130, 36, 26],
] as const;

function Room({ tone, t }: { tone: "warm" | "cool"; t: number }) {
  const warm = tone === "warm";
  return (
    <>
      <rect width={WIDE} height={HIGH} fill={warm ? "#6d4a37" : "#2c4a5e"} />
      <rect x={warm ? 10 : 112} y={10} width={38} height={34} rx={1.5} fill={warm ? "#f6c983" : "#9cc7dc"} />
      <path d={warm ? "M29 10 V44 M10 27 H48" : "M131 10 V44 M112 27 H150"} stroke={warm ? "#6d4a37" : "#2c4a5e"} strokeWidth={2} />
      <rect y={70} width={WIDE} height={20} fill={warm ? "#4b3024" : "#1c3342"} />
      <circle cx={warm ? 132 : 24} cy={28} r={wave(t, 0.8, 9, 9.6)} fill={warm ? "#ffdf9e" : "#d3ecf7"} opacity={0.5} />
    </>
  );
}

const PAPERS = Array.from({ length: 34 }, (_, index) => ({
  x: (index * 47) % WIDE,
  y: (index * 29) % 110,
  color: ["#ffd23f", "#ff5d8f", "#46e0c5", "#8f7bff"][index % 4]!,
  speed: 20 + ((index * 13) % 22),
}));

/** How high a ball is, `t` seconds in, from 0 on the floor to 1 at the top. It is dropped from the top. */
const bounce = (t: number) => {
  const at = (((t + 0.4) % 0.8) + 0.8) % 0.8;
  return 1 - ((at - 0.4) / 0.4) ** 2;
};

/** Someone runs and jumps over a gap, between 0.5 and 1.3 seconds in. */
export const jumpAt = (t: number) => {
  const up = Math.min(1, Math.max(0, (t - 0.5) / 0.8));
  return { x: 24 + t * 62, lift: 4 * up * (1 - up) * 22, running: up === 0 || up === 1 };
};

/** Where the walker of `dusk` is. */
export const walkAt = (t: number) => 34 + t * 24;

export const SCENES = {
  dusk: (t, id) => (
    <>
      <Sky id={id} from="#f4774f" to="#ffd28a" />
      <circle cx={112} cy={44} r={17} fill="#fff0c2" />
      <path d="M0 62 C24 44 42 52 66 60 C90 46 120 44 160 60 V90 H0 Z" fill="#b2475a" />
      <path d="M0 72 C36 60 92 74 160 66 V90 H0 Z" fill="#5f2a4a" />
      <Walker who="a" x={walkAt(t)} y={82} stride={t * 7} />
    </>
  ),
  city: (t, id) => (
    <>
      <Sky id={id} from="#0c1638" to="#3b62b5" />
      <circle cx={30} cy={18} r={8} fill="#e9f0ff" />
      {TOWERS.map(([x, y, width], tower) => (
        <g key={x}>
          <rect x={x} y={y} width={width} height={HIGH - y} fill={tower % 2 ? "#101b3c" : "#18264f"} />
          {Array.from({ length: 12 }, (_, light) =>
            (light * 7 + tower * 5) % 3 ? <rect key={light} x={x + 3 + (light % 3) * (width / 3.4)} y={y + 5 + Math.floor(light / 3) * 9} width={2.6} height={3.6} fill="#ffd97a" /> : null,
          )}
        </g>
      ))}
      <rect y={76} width={WIDE} height={14} fill="#0a1024" />
      <g transform={`translate(${((t * 46 + 20) % 220) - 30} 79)`}>
        <path d="M24 1 L46 -3 V8 Z" fill="#fff3b0" opacity={0.45} />
        <path d="M0 3 C0 -1 4 -1 6 -2 L9 -7 H18 L22 -2 C25 -1 26 0 26 3 Z" fill="#ff6b57" />
        <circle cx={6} cy={4} r={3} fill="#000" />
        <circle cx={20} cy={4} r={3} fill="#000" />
      </g>
    </>
  ),
  /** Person A talks toward the right. */
  talk: (t) => (
    <>
      <Room tone="warm" t={t} />
      <Bust who="a" x={74} y={48} way={1} talking t={t} />
    </>
  ),
  /** Person A, silent, in the same room. */
  quiet: (t) => (
    <>
      <Room tone="warm" t={t} />
      <Bust who="a" x={74} y={48} way={1} t={t} />
    </>
  ),
  /** Person B listens toward the left. */
  listen: (t) => (
    <>
      <Room tone="cool" t={t} />
      <Bust who="b" x={86} y={48} way={-1} t={t} />
    </>
  ),
  /** Person B answers toward the left. */
  answer: (t) => (
    <>
      <Room tone="cool" t={t} />
      <Bust who="b" x={86} y={48} way={-1} talking t={t} />
    </>
  ),
  shocked: (t) => (
    <>
      <Room tone="cool" t={t} />
      <Bust who="b" x={86} y={48} way={-1} mood="shock" t={t} />
    </>
  ),
  plain: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#4a5060" />
      <Bust who="a" x={80} y={48} way={0} t={t} />
    </>
  ),
  /** Someone speaks straight to us. */
  host: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#2f6b5d" />
      <circle cx={132} cy={22} r={26} fill="#3f8a78" />
      <rect x={10} y={44} width={22} height={46} rx={3} fill="#245347" />
      <Bust who="a" x={80} y={48} way={0} talking mood="glad" t={t} />
    </>
  ),
  two: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#5a5148" />
      <rect x={62} y={10} width={36} height={30} fill="#bcd6df" />
      <rect y={74} width={WIDE} height={16} fill="#3b332c" />
      <Walker who="a" x={52} y={82} size={1.35} stride={0.3 + Math.sin(t) * 0.08} />
      <Walker who="b" x={108} y={82} size={1.35} way={-1} stride={0.3 + Math.cos(t) * 0.08} />
    </>
  ),
  jump: (t) => {
    const { x, lift, running } = jumpAt(t);
    return (
      <>
        <rect width={WIDE} height={HIGH} fill="#a9dcef" />
        <circle cx={26} cy={18} r={9} fill="#fff6c9" />
        <rect y={74} width={66} height={16} fill="#5d9a52" />
        <rect x={94} y={74} width={66} height={16} fill="#5d9a52" />
        <rect x={66} y={80} width={28} height={10} fill="#3d7fb8" />
        <Walker who="a" x={x} y={74} stride={running ? t * 15 : 1.5} lift={lift} />
      </>
    );
  },
  ball: (t) => {
    const up = bounce(t);
    return (
      <>
        <rect width={WIDE} height={HIGH} fill="#7a4fd6" />
        <rect y={72} width={WIDE} height={18} fill="#4f2fa0" />
        <ellipse cx={80} cy={77} rx={17 - up * 8} ry={2.8 - up} fill="#000" opacity={0.35} />
        <g transform={`translate(80 ${66 - up * 42}) rotate(${t * 220})`}>
          <circle r={10} fill="#ffb02e" />
          <path d="M-10 0 H10 M0 -10 V10" stroke="#9c5a00" strokeWidth={1.5} />
        </g>
      </>
    );
  },
  /** A tower falls apart. It looks right backwards too. */
  blocks: (t) => {
    const fallen = Math.min(1, Math.max(0, (t - 0.5) / 0.8)) ** 2;
    return (
      <>
        <rect width={WIDE} height={HIGH} fill="#f0c98b" />
        <rect y={74} width={WIDE} height={16} fill="#b07d45" />
        {["#d9482b", "#3f7fe0", "#2f9e6e", "#f2f2f2", "#8f5bd6"].map((color, index) => {
          const side = index % 2 ? 1 : -1;
          const top = 60 - index * 14;
          return (
            <rect key={color} x={-7} y={-7} width={14} height={14} rx={1.5} fill={color} transform={`translate(${80 + side * fallen * (14 + index * 11)} ${top + 7 + fallen * index * 14}) rotate(${side * fallen * 90 * (1 + (index % 3))})`} />
          );
        })}
      </>
    );
  },
  sun: (_, id) => (
    <>
      <Sky id={id} from="#ff8a5c" to="#ffd9a0" />
      <circle cx={80} cy={42} r={25} fill="#fff6d8" />
      <path d="M0 78 C50 70 110 72 160 78 V90 H0 Z" fill="#7a2f4c" />
    </>
  ),
  record: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#1f5f66" />
      <circle cx={80} cy={42} r={25} fill="#15151a" />
      {[21, 17, 13].map((r) => <circle key={r} cx={80} cy={42} r={r} fill="none" stroke="#3a3a44" strokeWidth={0.7} />)}
      <g transform={`rotate(${t * 200} 80 42)`}>
        <circle cx={80} cy={42} r={8} fill="#ffb02e" />
        <path d="M80 42 L80 35" stroke="#7a4a00" strokeWidth={1.6} />
      </g>
      <circle cx={80} cy={42} r={1.5} fill="#15151a" />
      <path d="M122 12 L112 44 L98 50" stroke="#e8e8ee" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  bowl: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#8a3f2b" />
      <rect y={68} width={WIDE} height={22} fill="#5f2818" />
      <ellipse cx={80} cy={48} rx={36} ry={8} fill="#ffce73" />
      <path d="M44 48 C46 76 114 76 116 48 C112 58 48 58 44 48 Z" fill="#f5f0e6" />
      {[66, 80, 94].map((x, index) => (
        <path key={x} d={`M${x} 36 q${Math.sin(t * 3 + index) * 5} -8 0 -14 q${Math.cos(t * 3 + index) * 5} -6 0 -10`} stroke="#fff" strokeOpacity={0.55} strokeWidth={2} fill="none" strokeLinecap="round" />
      ))}
    </>
  ),
  grave: () => (
    <>
      <rect width={WIDE} height={HIGH} fill="#53606b" />
      <rect y={66} width={WIDE} height={24} fill="#333e3a" />
      <path d="M62 72 V36 A18 18 0 0 1 98 36 V72 Z" fill="#b3bbc0" />
      <path d="M80 30 V48 M73 37 H87" stroke="#6f7a82" strokeWidth={3} />
      <circle cx={70} cy={70} r={3} fill="#e7516d" />
      <circle cx={76} cy={72} r={3} fill="#f3e9ee" />
    </>
  ),
  clock: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#d8b377" />
      <circle cx={80} cy={45} r={32} fill="#fffaf0" stroke="#4a3320" strokeWidth={4} />
      {Array.from({ length: 12 }, (_, hour) => <rect key={hour} x={79} y={17} width={2} height={5} fill="#4a3320" transform={`rotate(${hour * 30} 80 45)`} />)}
      <path d="M80 45 V30" stroke="#4a3320" strokeWidth={4} strokeLinecap="round" transform={`rotate(${350 + t * 3} 80 45)`} />
      <path d="M80 45 V22" stroke="#4a3320" strokeWidth={2.6} strokeLinecap="round" transform={`rotate(${340 + t * 36} 80 45)`} />
    </>
  ),
  phone: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#3a2b4d" />
      <rect x={56} y={6} width={48} height={92} rx={7} fill="#0e0e14" />
      <rect x={60} y={11} width={40} height={84} rx={4} fill="#eef1f8" />
      <rect x={64} y={18} width={26} height={11} rx={5} fill="#cfd6e6" />
      {t > 0.35 ? <rect x={70} y={34} width={26} height={11} rx={5} fill="#3f7fe0" /> : null}
      {t > 0.8 ? <rect x={64} y={50} width={30} height={16} rx={5} fill="#cfd6e6" /> : null}
      <path d="M52 92 C50 70 54 62 60 60 M108 92 C112 74 110 60 102 56" stroke={SKIN.a} strokeWidth={9} strokeLinecap="round" fill="none" />
    </>
  ),
  /** A door swings open. */
  door: (t) => {
    const open = Math.min(1, Math.max(0, (t - 0.3) / 0.9));
    return (
      <>
        <rect width={WIDE} height={HIGH} fill="#39424e" />
        <rect y={78} width={WIDE} height={12} fill="#20262e" />
        <rect x={56} y={12} width={48} height={66} fill="#ffe7a8" />
        <path d={`M56 12 L${104 - open * 34} ${12 + open * 7} V${78 + open * 7} L56 78 Z`} fill="#8a5a34" />
        <circle cx={98 - open * 33} cy={47 + open * 4} r={1.8} fill="#ffd97a" />
      </>
    );
  },
  night: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#16213a" />
      <rect x={104} y={12} width={34} height={28} fill="#2f4675" />
      <circle cx={126} cy={22} r={5} fill="#e9f0ff" />
      <rect x={14} y={56} width={110} height={24} rx={6} fill="#31486f" />
      <rect x={18} y={48} width={30} height={14} rx={6} fill="#d7deec" />
      <ellipse cx={38} cy={47} rx={9} ry={7} fill={SKIN.a} />
      <path d="M29 47 C29 37 47 37 47 45 C42 41 34 42 29 47 Z" fill={HAIR.a} />
      <path d={`M48 58 C66 ${wave(t, 1.6, 46, 50)} 94 ${wave(t, 1.6, 46, 50)} 122 60 V74 H48 Z`} fill="#4565a0" />
      {[0, 1, 2].map((index) => {
        const up = (t * 0.5 + index / 3) % 1;
        return <text key={index} x={54 + up * 16} y={42 - up * 26} fontSize={6 + up * 5} fontWeight={700} fill="#c9d8f5" opacity={1 - up}>z</text>;
      })}
    </>
  ),
  party: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#8a1456" />
      {[20, 80, 140].map((x, index) => (
        <path key={x} d={`M${x} -4 L${x - 24 + Math.sin(t * 4 + index * 2) * 30} 90 h34 Z`} fill={["#ffd23f", "#46e0c5", "#ff7ab0"][index]} opacity={0.35} />
      ))}
      {[22, 56, 92, 130].map((x, index) => (
        <g key={x} transform={`translate(0 ${-Math.abs(Math.sin(t * 7 + index)) * 7})`}>
          <Walker who={index % 2 ? "b" : "a"} x={x} y={92} size={1.15} stride={t * 9 + index} way={index % 2 ? -1 : 1} />
          <path d={`M${x - 3} 56 L${x - 10} 38 M${x + 3} 56 L${x + 10} 38`} stroke={index % 2 ? COAT.b : COAT.a} strokeWidth={4} strokeLinecap="round" />
        </g>
      ))}
      {PAPERS.map(({ x, y, color, speed }, index) => (
        <rect key={index} x={x} y={((y + t * speed) % 110) - 10} width={2.6} height={4} fill={color} transform={`rotate(${t * 160 + index * 40} ${x} ${((y + t * speed) % 110) - 10})`} />
      ))}
    </>
  ),
  /** Person A in front of a screen that can be taken out. */
  green: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#12c43c" />
      <Bust who="a" x={80} y={48} way={0} talking mood="glad" t={t} />
    </>
  ),
  blue: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#1538e0" />
      <Bust who="a" x={80} y={48} way={0} talking mood="glad" t={t} />
    </>
  ),
  /** Light on black, for laying over a picture. */
  sparks: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#000" />
      {PAPERS.slice(0, 26).map(({ x, y, speed }, index) => {
        const up = (((y / 110 + (t * speed) / 90) % 1) + 1) % 1;
        return <circle key={index} cx={x + Math.sin(t * 2 + index) * 6} cy={96 - up * 104} r={1 + (index % 3) * 0.9} fill={index % 2 ? "#ffb347" : "#ffe1a0"} opacity={1 - up * 0.7} />;
      })}
    </>
  ),
  forest: (t, id) => (
    <>
      <Sky id={id} from="#cfe8d8" to="#f4f2d8" />
      <path d="M0 52 L24 24 L44 44 L74 14 L106 46 L128 28 L160 54 V90 H0 Z" fill="#8fb3a8" />
      {[6, 26, 44, 112, 130, 150].map((x, index) => (
        <path key={x} d={`M${x} ${30 + (index % 3) * 6} l12 ${44 - (index % 3) * 4} h-24 Z`} fill={index % 2 ? "#2f6b4f" : "#3f8060"} />
      ))}
      <path d="M0 72 C50 66 110 68 160 74 V90 H0 Z" fill="#587a45" />
      <path d={`M60 90 C74 80 ${82 + Math.sin(t * 2)} 76 78 69 L84 69 C92 77 92 82 100 90 Z`} fill="#8fc7e0" />
    </>
  ),
  /** From behind, so that we see where person B looks. */
  behind: (t) => (
    <>
      <rect width={WIDE} height={HIGH} fill="#a9dcef" />
      <rect y={60} width={WIDE} height={30} fill="#5d9a52" />
      <rect x={100} y={26} width={26} height={36} fill="#f2e3c9" />
      <path d="M96 28 L113 14 L130 28 Z" fill="#b2475a" />
      <rect x={109} y={44} width={8} height={18} fill="#7a4a2b" />
      <g transform={`translate(${46 + Math.sin(t) * 0.6} 48)`}>
        <path d="M-31 50 C-31 27 -17 21 0 21 C17 21 31 27 31 50 Z" fill={COAT.b} />
        <ellipse cx={0} cy={-3} rx={16} ry={18.5} fill={HAIR.b} />
        <rect x={-6} y={12} width={12} height={12} fill={SKIN.b} />
      </g>
    </>
  ),
  paper: () => <rect width={WIDE} height={HIGH} fill="#20242c" />,
  black: () => <rect width={WIDE} height={HIGH} fill="#000" />,
} satisfies Record<string, (t: number, id: string) => ReactNode>;

export type SceneId = keyof typeof SCENES;
