/** Demos for the topics of the playbook, by topic id. */
import { ease } from "@/lib/editor/animate";
import { LOOKS } from "@/lib/editor/effects";
import { LOOK_IDS } from "@/lib/editor/schema";
import type { Block, Film, Framing, Shot, Sound, Tone } from "../film";
import { jumpAt, Walker, walkAt, type PersonId, type SceneId } from "../scenes";
import { joined, MIDDLE, OPTION_FILMS } from "./options";

const close = (x: number, y: number, scale: number): Framing => ({ x, y, scale });
const FACE_A = close(74, 46, 1.5);
const FACE_B = close(86, 46, 1.5);

const shot = (label: string, tone: Tone, scene: Shot["scene"], from: number, to: number, more: Partial<Shot> = {}): Shot => ({ label, tone, scene, from, to, ...more });
const sound = (label: string, tone: Tone, from: number, to: number, more: Partial<Sound> = {}): Sound => ({ label, tone, from, to, ...more });

/** Shots played one after another. Each is a name, a color, a scene, a length, and anything else. */
type Step = [label: string, tone: Tone, scene: Shot["scene"], seconds: number, more?: Partial<Shot>];
const inOrder = (steps: readonly Step[]) => {
  let from = 0;
  return steps.map(([label, tone, scene, seconds, more]) => {
    const made = shot(label, tone, scene, from, from + seconds, more);
    from += seconds;
    return made;
  });
};
const sequence = (says: string, steps: readonly Step[], more: Partial<Film> = {}): Film => {
  const shots = inOrder(steps);
  const seconds = shots.at(-1)!.to;
  // The shots side by side, at the middle of each. A moment of its own says more where one is given.
  const panes = more.poster === undefined && shots.length > 1 ? shots.slice(0, 3).map((part) => (part.from + part.to) / 2) : undefined;
  return { says, seconds, poster: shots[0]!.to * 0.6, panes, shots, ...more };
};

const Words = ({ x = 80, y = 48, size = 11, fill = "#fff", children }: { x?: number; y?: number; size?: number; fill?: string; children: React.ReactNode }) => (
  <text x={x} y={y} fontSize={size} fontWeight={700} textAnchor="middle" fill={fill} style={{ fontFamily: "var(--app-sans)" }}>
    {children}
  </text>
);
const Spot = ({ x, y }: { x: number; y: number }) => (
  <g fill="none">
    <circle cx={x} cy={y} r={9} stroke="#14110a" strokeWidth={3.4} />
    <circle cx={x} cy={y} r={9} stroke="#fff" strokeWidth={1.6} />
  </g>
);

const block = (id: string, scene: SceneId, tone: Tone, from: number, to: number, start = 0.4): Block => ({ id, scene, tone, from, to, start });
const TRIM_SECONDS = 4.4;
const trimmed = (says: string, before: readonly Block[], after: readonly Block[], watch: string | undefined, notes: [string, string, string]): Film => ({
  says,
  seconds: TRIM_SECONDS,
  poster: 0,
  shots: [],
  trim: { before, after, watch },
  notes: [[0, notes[0]], [1.3, notes[1]], [2.3, notes[2]]],
});
const A = (from: number, to: number, start?: number) => block("a", "dusk", "a", from, to, start);
const B = (from: number, to: number, start?: number) => block("b", "jump", "b", from, to, start);
const C = (from: number, to: number, start?: number) => block("c", "city", "c", from, to, start);

/** Two people talk, with the sound cut before, on or after the picture. */
const talkCut = (says: string, heard: number, seen: number, notes: Film["notes"]): Film => ({
  says,
  seconds: 3.6,
  poster: 1.5,
  panes: [0.5, 2.8],
  shots: [
    shot("Picture A", "a", (local) => (local < heard ? "talk" : "quiet"), 0, seen, { frame: FACE_A }),
    shot("Picture B", "b", (local) => (local + seen < heard ? "listen" : "answer"), seen, 3.6, { frame: FACE_B }),
  ],
  sounds: [sound("Sound A", "a", 0, heard), sound("Sound B", "b", heard, 3.6, { lane: 1 })],
  notes,
});

/** What the camera sees of two people who face each other, from above and in the frame. */
const lineShot = (from: number, to: number, crossed: boolean, label: string): Shot[] => [
  shot("", "plain", "paper", from, to, { region: { x: 0, y: 0, w: 42, h: 100 } }),
  shot(label, crossed ? "b" : "a", "two", from, to, { region: { x: 42, y: 0, w: 58, h: 100 }, frame: close(80, 52, 1.1), effects: crossed ? { mirror: true } : undefined }),
];

const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const colors = (names: readonly SceneId[], length: number, prefix = ""): Step[] => names.map((scene, index) => [`${prefix}${index + 1}`, (["a", "b", "c", "d"] as const)[index % 4]!, scene, length]);

const followJump = (scale: number) => (local: number, start = 0) => {
  const { x, lift } = jumpAt(local + start);
  return close(x, 51 - lift * 0.9, scale);
};

const person = (who: PersonId, x: number, stride: number) => <Walker who={who} x={x} y={82} stride={stride} />;

export const TOPIC_FILMS: Readonly<Record<string, Film>> = {
  // ---------- Deciding where to cut ----------
  "reason-to-cut": sequence("Each shot adds something the last one couldn't show.", [["Who", "a", "two", 1.3], ["What", "b", "phone", 1.3, { at: (t) => t + 0.5 }], ["Reaction", "c", "shocked", 1.4, { frame: FACE_B }]], {
    notes: [[0, "Two people in a room."], [1.3, "New: what the message says."], [2.6, "New: how it lands."]],
  }),
  "cut-on-thought": sequence("The cut comes as one thought ends, not in the middle of it.", [["A", "a", (t) => (t < 1.5 ? "talk" : "quiet"), 1.9, { frame: FACE_A }], ["B", "b", "answer", 1.6, { frame: FACE_B }]], {
    sounds: [sound("Sentence", "a", 0, 1.5), sound("Reply", "b", 2, 3.5)],
    notes: [[0, "The thought runs on. Don't cut yet."], [1.5, "It ends. A breath."], [1.9, "Now cut."]],
  }),
  "eye-trace": sequence("The thing to look at stays in the same place across the cut.", [["A", "a", "sun", 1.5], ["B", "b", "record", 1.5]], {
    over: () => <Spot x={80} y={42} />,
    notes: [[0, "You look here."], [1.5, "The next thing is already there."]],
  }),
  "what-a-pair-says": sequence("The face never changes. The shot before it does.", [["Soup", "a", "bowl", 1], ["Face", "plain", "plain", 1.2, { frame: close(80, 46, 1.5) }], ["Grave", "d", "grave", 1], ["Same face", "plain", "plain", 1.2, { frame: close(80, 46, 1.5) }]], {
    notes: [[0, "Soup."], [1, "Hungry?"], [2.2, "A grave."], [3.2, "Now sad. It is the same shot."]],
  }),
  "hide-a-cut": sequence("Movement across the cut hides it.", [["Wide", "a", "jump", 0.9], ["Close", "b", "jump", 1.2, { at: (t) => t + 0.9, frame: (t) => followJump(2)(t, 0.9) }]], { slow: [0.6, 1.3] }),

  // ---------- Cuts ----------
  "hard-cut": sequence("Picture and sound change together, in a single frame.", [["Picture A", "a", "dusk", 1.5], ["Picture B", "b", "city", 1.5]], { sounds: [sound("Sound A", "a", 0, 1.5), sound("Sound B", "b", 1.5, 3, { lane: 1 })] }),
  "j-cut": talkCut("You hear the next shot before you see it.", 1.1, 1.9, [[0, "You see A and hear A."], [1.1, "You already hear B, but still see A."], [1.9, "Now you see B too."]]),
  "l-cut": talkCut("The picture moves on while you still hear the last shot.", 1.9, 1.1, [[0, "You see A and hear A."], [1.1, "You see B, but still hear A."], [1.9, "Now you hear B too."]]),
  "sound-bridge": sequence("One sound carries over the change of scene.", [["Scene 1", "a", "talk", 1.6, { frame: FACE_A }], ["Scene 2", "b", "city", 1.8]], {
    sounds: [sound("The same voice runs on", "d", 0, 3.4)],
    notes: [[0, "Someone starts a story."], [1.6, "New place, same voice. It feels like one piece."]],
  }),
  "counterpoint-sound": sequence("The music says one thing and the picture another.", [["Disaster", "b", "blocks", 3]], { poster: 1.1, sounds: [sound("Cheerful song", "a", 0, 3)] }),
  "cut-on-action": sequence("The jump starts in one shot and lands in the next.", [["Wide", "a", "jump", 0.9], ["Close", "b", "jump", 1.2, { at: (t) => t + 0.9, frame: (t) => followJump(2)(t, 0.9) }]], {
    slow: [0.5, 1.4],
    notes: [[0, "A wide shot."], [0.5, "The jump starts."], [0.9, "Cut in mid-air. The same jump carries on."]],
  }),
  "exit-entrance": sequence("Out on the right, in from the left, still going right.", [["A", "a", "dusk", 1.5, { at: (t) => 3.2 + t * 1.6 }], ["B", "b", "forest", 1.9]], {
    over: (t) => (t > 1.5 ? person("a", -8 + (t - 1.5) * 50, t * 9) : null),
    notes: [[0, "Leaves on the right."], [1.5, "Comes in from the left, still traveling right."]],
  }),
  "match-cut": sequence("Two different things share one shape in one place.", [["Sun", "a", "sun", 1.6], ["Record", "b", "record", 1.6]], {
    poster: 1,
    over: (t) => (Math.abs(t - 1.6) < 0.5 ? <circle cx={80} cy={42} r={26.5} fill="none" stroke="#fff" strokeWidth={1.4} /> : null),
    notes: [[0, "A round sun."], [1.6, "A round record, in the same spot."]],
  }),
  "movement-match": sequence("The same move carries on in another place.", [["Walk", "a", "dusk", 1.5], ["Drive", "b", "city", 1.8, { at: (t) => t + 0.5 }]], { notes: [[0, "Moving right."], [1.5, "Another scene, still moving right."]] }),
  "sound-match": sequence("Two sounds that are alike join two scenes.", [["Ball", "a", "ball", 1.6], ["Clock", "b", "clock", 1.6]], {
    sounds: [sound("Bounce", "a", 0, 1.6, { hits: [0.4, 1.2] }), sound("Tick", "b", 1.6, 3.2, { hits: [2, 2.8] })],
    notes: [[0, "Bounce, bounce."], [1.6, "Tick, tick. The beat runs on."]],
  }),
  "conceptual-match": sequence("An idea joins the shots, not a shape.", [["Cozy bed", "a", "night", 1.5], ["Resting forever", "b", "grave", 1.5]]),
  "invisible-cut": {
    says: "Something dark fills the frame, and the cut hides behind it.",
    seconds: 3,
    poster: 1.2,
    shots: [shot("Take 1", "a", "dusk", 0, 1.5), shot("Take 2", "b", "forest", 1.5, 3)],
    over: (t) => <rect x={-180 + ((t - 0.9) / 1.2) * 340} y={-5} width={180} height={100} fill="#08060a" />,
    slow: [0.9, 2.1],
    notes: [[0, "Take one."], [1.1, "Someone walks past the camera."], [1.5, "The cut is in the dark."], [1.9, "Take two. It looks like one shot."]],
  },
  "jump-cut": sequence("A piece is missing, so the walker skips forward.", [["A", "a", "dusk", 1], ["A", "a", "dusk", 0.8, { at: (t) => t + 2.1 }], ["A", "a", "dusk", 1, { at: (t) => t + 3.8 }]], {
    notes: [[0, "One shot."], [1, "Skip."], [1.8, "Skip again. Same camera, same place."]],
  }),
  "punch-in-cut": sequence("The same shot, closer at the cut. One camera looks like two.", [["Wide", "a", "host", 1.4], ["Closer", "a", "host", 1.4, { at: (t) => t + 1.4, frame: close(80, 42, 1.45) }]]),
  "axial-cut": sequence("Jumps closer along the same line, without moving to the side.", [["Far", "a", "two", 1.2], ["Nearer", "b", "two", 1, { frame: close(80, 44, 1.7), at: (t) => t + 1.2 }], ["Close", "c", "two", 1.1, { frame: close(56, 34, 3.4), at: (t) => t + 2.2 }]]),
  "smash-cut": sequence("From total quiet into full noise, with nothing in between.", [["Quiet", "b", "night", 2], ["Loud", "a", "party", 1.6]], {
    poster: 2.3,
    sounds: [sound("Near silence", "b", 0, 2, { levels: [[0, 0.12]] }), sound("Full volume", "a", 2, 3.6)],
  }),
  "comic-reversal": sequence("Say it will never happen. Cut to it happening.", [["“Never.”", "b", "answer", 1.5, { frame: FACE_B }], ["Oh.", "a", "party", 1.7]], {
    over: (t) => (t < 1.5 ? <Words y={80}>“I will never dance.”</Words> : null),
  }),
  "contrast-cut": sequence("Two opposite moods, side by side.", [["Warm", "a", "sun", 1.6], ["Cold", "b", "grave", 1.6]]),
  "cut-to-black": sequence("The picture is gone in one frame.", [["A", "a", "shocked", 1.6, { frame: FACE_B }], ["Black", "plain", "black", 1.3]], {
    sounds: [sound("Sound stops too", "a", 0, 1.6)],
  }),
  "flash-cut": sequence("A glimpse of another shot, gone before you are sure.", [["A", "a", "plain", 1.5, { frame: close(80, 46, 1.4) }], ["", "b", "grave", 0.14], ["A", "a", "plain", 1.4, { frame: close(80, 46, 1.4), at: (t) => t + 1.6 }]], { slow: [1.4, 1.75], poster: 1.55 }),
  "freeze-frame": { ...OPTION_FILMS["speed-freeze"]!, over: (t) => (t > 0.9 && t < 1.9 ? <rect x={1} y={1} width={158} height={88} fill="none" stroke="#fff" strokeWidth={2} /> : null), notes: [[0, "Playing."], [0.9, "Held on one frame."], [1.9, "And on it goes."]] },
  "beat-cut": sequence("Every cut lands on a beat.", colors(["dusk", "city", "record", "ball", "sun", "jump", "party", "clock"], 0.5), {
    sounds: [sound("Music", "d", 0, 4, { hits: [0, ...beats] })],
  }),
  cutaway: sequence("Leaves for something else, then comes back.", [["Main", "a", "talk", 1.3, { frame: FACE_A }], ["Away", "c", "forest", 1.1], ["Main", "a", "talk", 1.3, { at: (t) => t + 2.4, frame: FACE_A }]], {
    sounds: [sound("The voice never stops", "a", 0, 3.7)],
  }),
  "insert-shot": sequence("A close look at one detail of the same scene.", [["Scene", "a", "two", 1.2], ["Detail", "b", "phone", 1.5], ["Scene", "a", "two", 1.1, { at: (t) => t + 2.7 }]]),
  "reaction-cut": sequence("Shows how it lands on someone.", [["Says it", "a", "talk", 1.5, { frame: FACE_A }], ["Hears it", "b", "shocked", 1.7, { frame: FACE_B }]]),
  "shot-reverse-shot": sequence("Two people in turn. Each looks across at the other.", [["A", "a", "talk", 1.2, { frame: FACE_A }], ["B", "b", "answer", 1.2, { frame: FACE_B }], ["A", "a", "talk", 1, { frame: FACE_A, at: (t) => t + 2.4 }], ["B", "b", "answer", 1, { frame: FACE_B }]], {
    notes: [[0, "A looks right."], [1.2, "B looks left. So they face each other."]],
  }),
  "eyeline-match": sequence("A look, and then the thing that is looked at.", [["Looks", "a", "quiet", 1.4, { frame: FACE_A }], ["Sees", "b", "door", 1.8]], {
    over: (t) => (t < 1.4 ? <path d="M104 42 h30 m-7 -5 l7 5 l-7 5" stroke="#fff" strokeWidth={2} fill="none" strokeDasharray={t < 0.5 ? "0 90" : undefined} /> : null),
  }),
  "pov-sequence": sequence("Looks, sees, reacts.", [["Looks", "b", "listen", 1.2, { frame: FACE_B }], ["Sees", "a", "phone", 1.5], ["Reacts", "b", "shocked", 1.3, { frame: FACE_B }]]),
  "delayed-reveal": sequence("The reaction first. What caused it comes after.", [["Reaction", "b", "shocked", 1.9, { frame: FACE_B }], ["Cause", "a", "party", 1.5]], { notes: [[0, "What is it?"], [1.9, "That."]] }),
  "cross-cut": sequence("Back and forth between two things that happen at once.", [["1", "a", "jump", 1, { at: (t) => t * 0.5 }], ["2", "b", "clock", 0.9], ["1", "a", "jump", 0.7, { at: (t) => 0.5 + t * 0.5 }], ["2", "b", "clock", 0.6, { at: (t) => t + 1 }], ["1", "a", "jump", 1, { at: (t) => 0.85 + t }]], {
    notes: [[0, "Someone runs."], [1, "Meanwhile, time is running out."], [1.9, "The shots get shorter."]],
  }),
  "parallel-editing": sequence("Two strands side by side, to compare them.", [["Rest", "b", "night", 1.1], ["Dance", "a", "party", 1.1], ["Rest", "b", "night", 1, { at: (t) => t + 2 }], ["Dance", "a", "party", 1, { at: (t) => t + 2 }]]),
  "elliptical-cut": sequence("The dull middle is left out.", [["Sets off", "a", "dusk", 1.4], ["Arrives", "b", "door", 1.6]], { notes: [[0, "Sets off on foot."], [1.4, "And is there. We fill in the walk."]] }),
  "overlapping-action": sequence("Part of the jump plays twice, so it lasts longer.", [["Wide", "a", "jump", 1.2], ["Close", "b", "jump", 1.1, { at: (t) => t + 0.6, frame: (t) => followJump(1.9)(t, 0.6) }], ["Low", "c", "jump", 1, { at: (t) => t + 0.9, frame: close(90, 50, 1.5) }]]),
  "montage-sequence": sequence("Many short shots squeeze a long time into seconds.", colors(["clock", "jump", "ball", "dusk", "city", "sun"], 0.6), { sounds: [sound("One piece of music", "d", 0, 3.6)] }),
  "intellectual-montage": sequence("Two pictures make a third idea.", [["Crowd", "a", "party", 1.5], ["Falling", "b", "blocks", 1.7]], { notes: [[0, "A party."], [1.5, "A collapse. Together: it can't last."]] }),
  "flashback-cut": sequence("A trigger takes us back, and the same one brings us home.", [["Now", "a", "listen", 1.1, { frame: FACE_B }], ["Then", "d", "dusk", 1.6, { effects: { look: "sepia" } }], ["Now", "a", "listen", 1.1, { frame: FACE_B, at: (t) => t + 2.7 }]]),
  "long-take": sequence("No cut. The shot moves closer and we wait.", [["One shot", "a", "two", 4, { frame: (t) => close(80 - t * 5, 48 - t * 3, 1 + t * 0.3) }]]),
  "reveal-behind": sequence("The next angle is from behind, and shows what was hidden.", [["Front", "b", "listen", 1.5, { frame: close(86, 48, 1.2) }], ["Behind", "a", "behind", 1.8]]),
  "multicam-cut": {
    says: "Several cameras film the same moment, and you pick one.",
    seconds: 3.6,
    poster: 1.5,
    shots: [
      ...(["two", "talk", "listen"] as const).map((scene, index) => shot("", "plain", scene, 0, 3.6, { region: { x: 74, y: 3 + index * 32, w: 24, h: 29 } })),
      ...inOrder([["Cam 1", "a", "two", 1.2, { region: { x: 2, y: 14, w: 70, h: 72 } }], ["Cam 2", "b", "talk", 1.2, { region: { x: 2, y: 14, w: 70, h: 72 }, at: (t) => t + 1.2 }], ["Cam 3", "c", "listen", 1.2, { region: { x: 2, y: 14, w: 70, h: 72 }, at: (t) => t + 2.4 }]]),
    ],
    over: (t) => <rect x={118.4} y={2.7 + Math.min(2, Math.floor(t / 1.2)) * 28.8} width={38.4} height={26} fill="none" stroke="#ff5a4d" strokeWidth={2} />,
  },
  "title-cut": sequence("Words on a plain background, cut like any other shot.", [["A", "a", "dusk", 1.3], ["Title", "plain", "black", 1.3], ["B", "b", "city", 1.2]], { poster: 1.8, over: (t) => (t >= 1.3 && t < 2.6 ? <Words>ONE YEAR LATER</Words> : null) }),

  // ---------- Transitions ----------
  "transition-mechanics": { ...joined("fade", { seconds: 1 }), says: "Where the clips overlap, both are on screen. So each needs spare footage.", slow: undefined, notes: [[0, "Only A."], [1, "Both, while they overlap."], [2, "Only B."]] },
  dissolve: joined("fade"),
  "match-dissolve": joined("fade", { seconds: 1.2, first: { scene: "sun" }, second: { scene: "record" }, says: "Two shapes that line up melt into each other." }),
  "fade-to-black": { says: "The picture sinks into black. An ending.", seconds: 3, poster: 1.6, shots: [shot("A", "a", "dusk", 0, 2, { out: { type: "fade", durationInFrames: 30 } })] },
  "dip-to-black": joined("dip-black"),
  "dip-to-white": joined("dip-white"),
  "flash-transition": joined("flash"),
  "blur-dissolve": joined("blur"),
  wipe: joined("wipe"),
  "clock-wipe": joined("clock"),
  iris: joined("iris"),
  "split-wipe": joined("split"),
  push: joined("push"),
  "slide-and-cover": joined("cover"),
  "whip-pan": joined("whip"),
  "zoom-transitions": joined("cross-zoom"),
  spin: joined("spin"),
  glitch: joined("glitch"),
  "light-leak": joined("light-leak"),
  "object-wipe": {
    says: "A passing bus wipes the next shot into view.",
    seconds: 3,
    poster: 1.5,
    shots: [shot("A", "a", "city", 0, 2.1), shot("B", "b", "forest", 0.9, 3, { in: { type: "wipe", durationInFrames: 36, direction: "right" } })],
    over: (t) => {
      const edge = ((t - 0.9) / 1.2) * 160;
      return t > 0.7 && t < 2.4 ? <g><rect x={edge - 50} y={-5} width={100} height={100} fill="#c8352b" />{[-38, -12, 14].map((x) => <rect key={x} x={edge + x} y={16} width={20} height={26} rx={2} fill="#1d1418" />)}</g> : null;
    },
    slow: [0.8, 2.2],
  },

  // ---------- Trims ----------
  ripple: trimmed("One clip gets shorter, and everything after it closes up.", [A(0, 1.6), B(1.6, 3), C(3, 4.2)], [A(0, 1), B(1, 2.4), C(2.4, 3.6)], "a", ["A runs too long.", "Its end is trimmed. B and C follow.", "The whole video is shorter."]),
  roll: trimmed("The cut moves. One clip gains what the other loses.", [A(0, 1.5), B(1.5, 3), C(3, 4.2)], [A(0, 2.2), B(2.2, 3, 1.1), C(3, 4.2)], "a", ["The cut comes too early.", "It moves later. A grows, B shrinks.", "Nothing else moved, and the length is the same."]),
  slip: trimmed("The clip stays put, and shows a different part of its footage.", [A(0, 1.4), B(1.4, 2.8, 0.4), C(2.8, 4.2)], [A(0, 1.4), B(1.4, 2.8, 0.9), C(2.8, 4.2)], "a", ["B starts before the jump.", "Its footage slides inside the clip. Watch the right picture.", "B now starts in mid-air. No clip moved."]),
  "slide-trim": trimmed("The clip moves, and its neighbors make room.", [A(0, 1.2), B(1.2, 2.4), C(2.4, 4.2)], [A(0, 2), B(2, 3.2), C(3.2, 4.2, 1.2)], "a", ["B comes too early.", "It moves later. A grows, C shrinks.", "B is unchanged, and so is the length."]),
  "split-and-remove": trimmed("Cut out the bad part, and the rest closes up.", [A(0, 1.4, 0), block("bad", "ball", "plain", 1.4, 2.4), block("c", "dusk", "a", 2.4, 4, 2.4)], [A(0, 1.4, 0), block("c", "dusk", "a", 1.4, 3, 2.4)], "a", ["Split on both sides of the bad part.", "Take it out.", "The two good parts meet."]),
  "insert-and-overwrite": trimmed("An insert pushes everything after it later.", [A(0, 1.5), C(1.5, 3)], [A(0, 1.5), B(1.5, 2.6), C(2.6, 4.1)], "a", ["A, then C.", "B goes in between, and C makes room.", "The video is longer. Laid on top instead, B would cover C."]),
  "replace-shot": trimmed("New footage in the same place, for the same time.", [A(0, 1.4), block("old", "ball", "plain", 1.4, 2.8), C(2.8, 4.2)], [A(0, 1.4), block("new", "jump", "b", 1.4, 2.8), C(2.8, 4.2)], "a", ["The middle shot is weak.", "Another file takes its place.", "The timing and the look stay."]),
  reorder: trimmed("The same clips in a better order.", [A(0, 1.4), B(1.4, 2.8), C(2.8, 4.2)], [C(0, 1.4), A(1.4, 2.8), B(2.8, 4.2)], undefined, ["A, B, C.", "C moves to the front.", "C, A, B. Each took its own sound along."]),
  "make-room": trimmed("Opens an empty gap, for a pause or a title.", [A(0, 1.5), B(1.5, 3)], [A(0, 1.5), B(2.6, 4.1)], "a", ["A runs straight into B.", "Everything after the cut moves later.", "Now there is room."]),

  // ---------- Continuity and framing ----------
  "line-of-action": {
    says: "Stay on one side of the line, and left stays left.",
    seconds: 4.4,
    poster: 1,
    shots: [...lineShot(0, 1.4, false, "Camera 1"), ...lineShot(1.4, 2.8, false, "Camera 2").map((part) => (part.scene === "two" ? { ...part, tone: "c" as const, frame: close(74, 46, 1.35) } : part)), ...lineShot(2.8, 4.4, true, "Crossed")],
    over: (t) => {
      const crossed = t >= 2.8;
      const [x, y] = t < 1.4 ? [18, 74] : crossed ? [34, 16] : [50, 74];
      return (
        <g>
          <path d="M4 45 H64" stroke={crossed ? "#ff6b5e" : "#fff"} strokeWidth={1.2} strokeDasharray="3 2" />
          <circle cx={20} cy={45} r={5} fill="#d9482b" />
          <circle cx={48} cy={45} r={5} fill="#3f7fe0" />
          <g transform={`translate(${x} ${y}) rotate(${(Math.atan2(45 - y, 34 - x) * 180) / Math.PI})`}>
            <rect x={-6} y={-3.5} width={9} height={7} rx={1.5} fill="#fff" />
            <path d="M3 0 L8 -3.5 V3.5 Z" fill="#fff" />
          </g>
        </g>
      );
    },
    notes: [[0, "The camera is below the line. Red is on the left."], [1.4, "A new spot on the same side. Red is still on the left."], [2.8, "Over the line: they have swapped sides."]],
  },
  "thirty-degree-rule": sequence("Change the view enough, or the cut looks like a mistake.", [["Wide", "a", "two", 1.1], ["Too alike", "plain", "two", 1.1, { frame: close(82, 46, 1.08), at: (t) => t + 1.1 }], ["Wide", "a", "two", 1, { at: (t) => t + 2.2 }], ["Clear change", "c", "talk", 1.2, { frame: FACE_A }]], {
    notes: [[0, "A wide shot."], [1.1, "Almost the same view. It looks like a jump."], [2.2, "Again."], [3.2, "A clearly different view. It works."]],
  }),
  "screen-direction": sequence("Keeps going right, until we see the turn.", [["A", "a", "dusk", 1.3], ["B", "b", "jump", 1.3, { at: (t) => t * 0.6 }], ["Wrong way", "plain", "dusk", 1.4, { effects: { mirror: true }, at: (t) => t + 1 }]], { notes: [[0, "Going right."], [1.3, "Still going right."], [2.6, "Going left. Did they turn back?"]] }),
  "shot-sizes": sequence("Closer means more feeling. Wider means more place.", [["Wide", "a", "two", 1], ["Medium", "b", "two", 1, { frame: close(56, 44, 1.9), at: (t) => t + 1 }], ["Close", "c", "talk", 1, { frame: close(74, 48, 1.15) }], ["Very close", "d", "talk", 1, { frame: close(76, 44, 2.6), at: (t) => t + 1 }]], {
    notes: [[0, "Where are we?"], [1, "What are they doing?"], [2, "What do they feel?"], [3, "This matters."]],
  }),
  "framing-faces": sequence("Eyes a third of the way down, with room in front of them.", [["Good", "c", "talk", 1.8, { frame: close(86, 52, 1.35) }], ["Cramped", "plain", "talk", 1.6, { frame: close(53, 60, 1.35), at: (t) => t + 1.8 }]], {
    over: () => <path d="M0 30 H160 M53.3 0 V90 M106.6 0 V90" stroke="#fff" strokeOpacity={0.45} strokeWidth={0.7} />,
    notes: [[0, "Room to look into."], [1.8, "The nose is against the edge."]],
  }),
  crop: {
    says: "Keep part of the picture, and let it fill the frame.",
    seconds: 3.4,
    poster: 0.8,
    shots: [shot("Whole", "a", "two", 0, 1.5), shot("Cropped", "b", "two", 1.5, 3.4, { at: (t) => t + 1.5, frame: close(54, 46, 2) })],
    over: (t) => (t < 1.5 ? <path d="M0 0 H160 V90 H0 Z M14 23.5 V68.5 H94 V23.5 Z" fill="#000" fillOpacity={0.6} fillRule="evenodd" stroke="#fff" strokeWidth={0.8} /> : null),
  },
  "wide-to-vertical": {
    says: "Only about a third of the width survives, so choose where to look.",
    seconds: 4,
    poster: 0.8,
    shots: [shot("Wide", "a", "two", 0, 4)],
    over: (t) => {
      const x = 27 + 55 * ease("ease-in-out", (t - 1.4) / 0.9);
      return <path d={`M0 0 H160 V90 H0 Z M${x} 0 V90 H${x + 50.6} V0 Z`} fill="#000" fillOpacity={0.72} fillRule="evenodd" />;
    },
    notes: [[0, "Follow the person who matters."], [1.4, "Then move to the other."]],
  },

  // ---------- Pace ----------
  "vary-the-length": sequence("Long, short, short, long. A rhythm, not a metronome.", [["Long", "a", "dusk", 1.5], ["", "b", "city", 0.5], ["", "c", "ball", 0.4], ["Long", "d", "record", 1.4]]),
  "pause-in-rhythm": sequence("A quick run of shots, then one that lets you breathe.", [...colors(["party", "ball", "jump", "city"], 0.4), ["Breathe", "c", "forest", 2.2]]),
  "measured-shot-length": sequence("Most shots are short, and a few long ones pull the average up.", [["3 s", "a", "city", 0.6], ["2 s", "b", "dusk", 0.4], ["3 s", "c", "two", 0.6], ["14 s", "d", "forest", 2.4]]),

  // ---------- Speed and movement ----------
  "slow-motion": { ...OPTION_FILMS["speed-0.25"]!, seconds: 3.4, shots: [shot("Normal", "a", "jump", 0, 1), shot("Slow", "b", "jump", 1, 3.4, { at: (t) => 0.5 + t * 0.33 })], says: "The same jump takes three times as long." },
  "speed-up": { ...OPTION_FILMS["speed-4"]!, says: "The day flies by.", shots: [shot("Normal", "a", "city", 0, 1.2), shot("4 times as fast", "b", "city", 1.2, 3, { at: (t) => 1.2 + t * 4 })], seconds: 3 },
  "speed-ramp": {
    says: "Fast into the moment, slow through it, then back to normal.",
    seconds: 3.2,
    poster: 1.3,
    shots: [shot("Fast, slow, normal", "a", "jump", 0, 3.2, { at: (t) => (t < 0.35 ? t * 1.9 : t < 2.35 ? 0.665 + (t - 0.35) * 0.24 : 1.145 + (t - 2.35)) })],
    notes: [[0, "Fast."], [0.35, "Slow."], [2.35, "Normal again."]],
  },
  "speed-ramp-transition": {
    says: "A speeds into the cut, and B slows down out of it.",
    seconds: 3,
    poster: 1.4,
    shots: [shot("A speeds up", "a", "city", 0, 1.5, { at: (t) => t + t ** 4 * 0.35 }), shot("B slows down", "b", "dusk", 1.5, 3, { at: (t) => 1.5 - (1.5 - t) ** 3 * 0.35 + t * 0.5 })],
    slow: [1.2, 1.8],
  },
  "freeze-speed": { says: "A held frame stays alive if it slowly grows.", seconds: 3.4, poster: 2, shots: [shot("Plays", "a", "jump", 0, 0.9), shot("Held, and growing", "b", "jump", 0.9, 3.4, { at: () => 0.9, frame: (t) => close(80, 41, 1 + t * 0.12) })] },
  reverse: { says: "It un-happens.", seconds: 3.6, poster: 1.2, shots: [shot("Forward", "a", "blocks", 0, 1.7), shot("Backward", "b", "blocks", 1.7, 3.6, { at: (t) => 1.6 - t })] },
  "push-in": { ...OPTION_FILMS["camera-zoom-in"]!, seconds: 4, shots: [shot("One shot, creeping closer", "a", "listen", 0, 4, { frame: (t) => close(86, 48, 1 + t * 0.14) })] },
  "still-photo-move": { ...OPTION_FILMS["camera-pan-right"]!, seconds: 4, says: "A slow zoom and pan make a photo feel alive.", shots: [shot("A still photo", "c", "forest", 0, 4, { at: () => 0, frame: (t) => close(68 + t * 7, 46, 1.2 + t * 0.06) })] },
  "animated-punch": {
    says: "A very quick zoom that lands on one word.",
    seconds: 3,
    poster: 1.6,
    shots: [shot("One shot", "a", "host", 0, 3, { frame: (t) => close(80, 42, 1 + 0.5 * (ease("snap", (t - 1.2) / 0.25) - ease("ease-in-out", (t - 2.3) / 0.35))) })],
    notes: [[0, "And then she said..."], [1.2, "“WHAT?”"], [2.3, "And back."]],
  },
  "shake-and-handheld": sequence("Handheld drifts. Shake hits.", [["Handheld", "a", "host", 2.2, { effects: { movement: "handheld" } }], ["Shake", "b", "blocks", 1.4, { effects: { movement: "shake" } }]]),
  "other-movements": sequence("Pulse swells on the beat. Flicker is an unsteady light.", [["Pulse", "a", "record", 2, { effects: { movement: "pulse" } }], ["Flicker", "b", "two", 2, { effects: { movement: "flicker" } }]], { flickers: true }),
  keyframes: {
    says: "You set the points, and the clip moves between them.",
    seconds: 3.6,
    poster: 1.9,
    shots: [shot("Background", "b", "city", 0, 3.6)],
    over: (t) => {
      const go = ease("ease-in-out", (t - 0.6) / 0.9);
      const back = ease("ease-in-out", (t - 2) / 0.9);
      const x = 34 + 80 * go - 40 * back;
      const y = 62 - 34 * go + 18 * back;
      const size = 1 + 0.5 * go - 0.1 * back;
      return (
        <g>
          <path d="M34 62 L114 28 L74 46" fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.8} strokeDasharray="2 2" />
          {[[34, 62], [114, 28], [74, 46]].map(([cx, cy]) => <rect key={cx} x={cx! - 2} y={cy! - 2} width={4} height={4} fill="#fff" transform={`rotate(45 ${cx} ${cy})`} />)}
          <g transform={`translate(${x} ${y}) scale(${size}) rotate(${-8 * go + 8 * back})`}>
            <rect x={-16} y={-10} width={32} height={20} rx={3} fill="#f5b43c" />
            <path d="M-4 -5 L6 0 L-4 5 Z" fill="#14110a" />
          </g>
        </g>
      );
    },
    notes: [[0, "The first point."], [0.6, "On its way to the second, and growing."], [2, "On to the third."]],
  },
  easing: {
    says: "The same move with a different start and stop.",
    seconds: 3,
    poster: 1.1,
    shots: [shot("", "plain", "paper", 0, 3)],
    over: (t) => {
      const share = Math.min(1, Math.max(0, (t - 0.5) / 1.2));
      return (["linear", "ease-in-out", "snap", "overshoot"] as const).map((id, index) => (
        <g key={id}>
          <text x={8} y={13 + index * 21} fontSize={6} fill="#c9c9c9">{{ linear: "Steady", "ease-in-out": "Soft start and stop", snap: "Snap", overshoot: "Goes past, then settles" }[id]}</text>
          <path d={`M12 ${20 + index * 21} H148`} stroke="#4a5160" strokeWidth={1} />
          <circle cx={14 + ease(id, share) * 118} cy={20 + index * 21} r={4.4} fill={["#b8b8b8", "#f5b43c", "#7ea4ff", "#6fd9a8"][index]} />
        </g>
      ));
    },
  },
  "dolly-zoom": {
    says: "The person stays the same size while the world behind them swells.",
    seconds: 4,
    poster: 3,
    shots: [shot("World grows", "c", "forest", 0, 4, { frame: (t) => close(80, 46, 1 + t * 0.3) }), shot("Person stays", "a", "green", 0, 4, { lane: 1, effects: { key: "green", keyStrength: 50 } })],
  },

  // ---------- Sound ----------
  "clean-up-speech": trimmed("The dead air goes, and a short breath stays.", [block("hello", "talk", "a", 0, 1.3), block("um", "quiet", "plain", 1.3, 2.6), block("so", "talk", "a", 2.6, 4, 2)], [block("hello", "talk", "a", 0, 1.3), block("so", "talk", "a", 1.5, 2.9, 2)], "hello", ["A long “um” in the middle.", "Take it out.", "Leave a small gap, so it still sounds like a person."]),
  "fades-at-joins": sequence("A tiny fade on each side stops the click.", [["A", "a", "talk", 1.7, { frame: FACE_A }], ["B", "b", "answer", 1.7, { frame: FACE_B }]], {
    sounds: [sound("Fades out", "a", 0, 1.8, { levels: [[1.35, 1], [1.8, 0]] }), sound("Fades in", "b", 1.6, 3.4, { lane: 1, levels: [[1.6, 0], [2.05, 1]] })],
  }),
  "room-tone": sequence("One quiet sound under every shot glues them together.", [["A", "a", "talk", 1.2, { frame: FACE_A }], ["B", "b", "listen", 1.1, { frame: FACE_B }], ["C", "c", "two", 1.2]], { sounds: [sound("The sound of the room", "plain", 0, 3.5, { levels: [[0, 0.3]] })] }),
  ducking: sequence("The music steps back when someone speaks.", [["A", "a", (t) => (t > 1 && t < 2.7 ? "talk" : "quiet"), 4, { frame: FACE_A }]], {
    sounds: [sound("Voice", "a", 1, 2.7), sound("Music", "d", 0, 4, { lane: 1, levels: [[0.7, 1], [1, 0.22], [2.7, 0.22], [3.2, 1]] })],
    notes: [[0, "Music at full level."], [0.7, "It dips just before the voice."], [2.7, "And comes back."]],
  }),
  "cut-to-music": sequence("The jump lands on the beat, and not the cut.", [["A", "a", "dusk", 1.2], ["B", "b", "jump", 2, { at: (t) => t }]], { sounds: [sound("Music", "d", 0, 3.2, { hits: [0.5, 1.5, 2.5] })], notes: [[0, "A beat, somewhere in the shot."], [1.2, "The cut is off the beat."], [2.45, "The landing is on it."]] }),
  drop: sequence("The reveal comes exactly where the music lets go.", [["Build", "b", "clock", 2], ["Reveal", "a", "party", 1.8]], { sounds: [sound("Build, and drop", "d", 0, 3.8, { levels: [[0, 0.15], [1.75, 0.8], [1.8, 0], [2, 0], [2.01, 1]] })] }),
  "place-an-effect": sequence("The loudest point of the sound sits on the moment.", [["A", "a", "jump", 2.1]], { sounds: [sound("Thud", "b", 1.05, 2, { hits: [1.3], levels: [[1.05, 0.1], [1.28, 0.3], [1.3, 1], [2, 0]] })], slow: [1, 1.6], notes: [[0, "In the air."], [1.3, "The feet and the thud land together."]] }),
  riser: sequence("A sound climbs, stops, and a hit lands on the cut.", [["A", "a", "plain", 2.2, { frame: (t) => close(80, 46, 1 + t * 0.3) }], ["B", "b", "party", 1.4]], { sounds: [sound("Riser", "d", 0, 1.9, { levels: [[0, 0.05], [1.9, 1]] }), sound("Hit", "a", 2.2, 3.4, { hits: [2.2], levels: [[2.2, 1], [3.4, 0]] })], notes: [[0, "It climbs."], [1.9, "Silence."], [2.2, "Hit."]] }),
  "use-silence": sequence("The sound drops out just before the moment that matters.", [["Noise", "a", "party", 1.5], ["Silence", "b", "shocked", 1.9, { frame: FACE_B }]], { sounds: [sound("Everything", "a", 0, 1.5)] }),
  "fit-a-song": trimmed("Keep the start and the real ending, and lose the middle.", [block("start", "record", "d", 0, 1.5), block("middle", "record", "plain", 1.5, 2.9, 1), block("end", "record", "d", 2.9, 4.2, 2)], [block("start", "record", "d", 0, 1.5), block("end", "record", "d", 1.5, 2.8, 2)], "start", ["The song is too long.", "Whole bars come out of the middle.", "It still ends like a song."]),

  // ---------- Color and looks ----------
  "match-shots": sequence("Correct one shot until it sits beside the other.", [["A", "a", "talk", 1, { frame: FACE_A }], ["Too blue", "plain", "two", 1, { effects: { look: "cool", warmth: -60, brightness: -20 } }], ["A", "a", "talk", 1, { frame: FACE_A }], ["Matched", "c", "two", 1.2]]),
  "looks-table": sequence("Every ready look on the same shot.", LOOK_IDS.map((look): Step => [LOOKS[look].name, "plain", "two", 0.8, { effects: { look }, frame: close(80, 50, 1.25) }]).map(([, tone, scene, seconds, more]) => ["", tone, scene, seconds, more] as Step), {
    notes: LOOK_IDS.map((look, index) => [index * 0.8, LOOKS[look].name] as const),
    poster: 6.6,
  }),
  "color-controls": {
    says: "Each control on its own, from low to high.",
    seconds: 8,
    poster: 5,
    shots: (["brightness", "contrast", "saturation", "warmth"] as const).map((control, index) => shot("", "plain", "two", index * 2, index * 2 + 2, { effects: (t) => ({ [control]: Math.round(Math.sin(t * Math.PI) * 75) }) })),
    notes: [[0, "Brightness, up and down."], [2, "Contrast."], [4, "Saturation: how strong the colors are."], [6, "Warmth: from orange to blue."]],
  },
  "cinema-bars": OPTION_FILMS["bars-2.39"]!,
  grain: { says: "A fine moving texture over everything.", seconds: 3, poster: 1, shots: [shot("With grain", "a", "dusk", 0, 3)], finish: { grain: 55 } },
  "blur-and-focus": { says: "Blurred to sit back behind the words.", seconds: 3, poster: 2, shots: [shot("A", "a", "city", 0, 3, { effects: (t) => ({ blur: Math.round(45 * ease("ease-in-out", (t - 0.8) / 0.5)) }) })], over: (t) => (t > 1.1 ? <Words>Easy to read</Words> : null) },

  // ---------- Layers ----------
  "split-screen": { says: "Two things at once, side by side.", seconds: 3, poster: 1, shots: [shot("Left", "a", "talk", 0, 3, { region: { x: 0, y: 0, w: 49.6, h: 100 } }), shot("Right", "b", "listen", 0, 3, { lane: 1, region: { x: 50.4, y: 0, w: 49.6, h: 100 } })] },
  "picture-in-picture": { says: "A small picture in the corner of a big one.", seconds: 3, poster: 1, shots: [shot("Big", "c", "phone", 0, 3), shot("Small", "a", "host", 0.5, 3, { lane: 1, region: { x: 67, y: 58, w: 29, h: 36, radius: 6 } })] },
  "blurred-background": { says: "The whole picture, over a big blurred copy of itself.", seconds: 3, poster: 1, shots: [shot("Blurred copy", "plain", "dusk", 0, 3, { frame: close(80, 45, 1.6), effects: { blur: 70, brightness: -25 } }), shot("Whole picture", "a", "dusk", 0, 3, { lane: 1, region: { x: 34, y: 0, w: 32, h: 100 } })] },
  "blend-modes": OPTION_FILMS["blend-screen"]!,
  "double-exposure": { says: "Two pictures share the frame, and stay that way.", seconds: 3.4, poster: 2, shots: [shot("Face", "a", "plain", 0, 3.4, { frame: close(80, 46, 1.3) }), shot("City", "b", "city", 0.6, 3.4, { lane: 1, blend: "screen", opacity: (t) => Math.min(0.85, t * 1.2) })] },
  "green-screen": OPTION_FILMS["key-green"]!,
  "layer-order": { says: "The higher track covers the lower one.", seconds: 3.4, poster: 1.5, shots: [shot("Bottom", "c", "forest", 0, 3.4), shot("Middle", "b", "city", 0.6, 3.4, { lane: 1, region: { x: 12, y: 16, w: 50, h: 54, radius: 4 } }), shot("Top", "a", "dusk", 1.3, 3.4, { lane: 2, region: { x: 40, y: 38, w: 50, h: 54, radius: 4 } })] },

  // ---------- Words ----------
  "text-contrast": { says: "A soft dark patch behind the words makes them readable.", seconds: 3, poster: 2, shots: [shot("A", "a", "sun", 0, 3)], over: (t) => <g>{t > 1.3 ? <rect x={28} y={33} width={104} height={22} rx={4} fill="#000" opacity={0.62} /> : null}<Words>Read me</Words></g>, notes: [[0, "White on a bright sun."], [1.3, "The same words, now clear."]] },
  "text-animations": {
    says: "Four ways for words to arrive.",
    seconds: 6.4,
    poster: 1,
    shots: [shot("", "plain", "city", 0, 6.4, { effects: { brightness: -35 } })],
    over: (t) => {
      const which = Math.min(3, Math.floor(t / 1.6));
      const share = Math.min(1, (t % 1.6) / 0.4);
      const word = "New season";
      if (which === 0) return <g opacity={share}><Words>{word}</Words></g>;
      if (which === 1) return <g opacity={share} transform={`translate(0 ${12 * (1 - ease("ease-out", share))})`}><Words>{word}</Words></g>;
      if (which === 2) return <g transform={`translate(80 45) scale(${0.3 + 0.7 * ease("overshoot", share)}) translate(-80 -45)`}><Words>{word}</Words></g>;
      return <Words>{word.slice(0, Math.ceil(((t % 1.6) / 0.8) * word.length))}</Words>;
    },
    notes: [[0, "Fade."], [1.6, "Slide up."], [3.2, "Pop."], [4.8, "Typed out."]],
  },
  "caption-styles": {
    says: "The spoken word lights up.",
    seconds: 3,
    poster: 1,
    shots: [shot("A", "a", "host", 0, 3)],
    over: (t) => (
      <text x={80} y={80} fontSize={10} fontWeight={800} textAnchor="middle" stroke="#000" strokeWidth={2.4} paintOrder="stroke" style={{ fontFamily: "var(--app-sans)" }}>
        {["this", "changes", "every", "thing"].map((word, index) => <tspan key={word} dx={index ? 3 : 0} fill={Math.floor(t / 0.75) === index ? "#ffd83f" : "#fff"}>{word}</tspan>)}
      </text>
    ),
  },
  "safe-margins": { says: "Words inside the line. Nothing important outside it.", seconds: 3, poster: 1, shots: [shot("A", "a", "dusk", 0, 3)], over: () => <g><rect x={8} y={4.5} width={144} height={81} fill="none" stroke="#fff" strokeWidth={0.8} strokeDasharray="3 2" /><Words x={36} y={80} size={8}>Inside</Words></g> },

  // ---------- Structure, short form, generated footage ----------
  "late-in-early-out": trimmed("Skip the hello and the goodbye.", [block("hello", "door", "plain", 0, 1.3), block("point", "talk", "a", 1.3, 2.8), block("bye", "door", "plain", 2.8, 4.2)], [block("point", "talk", "a", 0, 1.5)], "point", ["Arrives, talks, leaves.", "Cut both ends.", "Only the part that matters."]),
  "vertical-safe-area": {
    says: "App buttons cover the edges. Keep faces and words in the clear part.",
    seconds: 3,
    poster: 1.5,
    shots: [shot("", "a", "host", 0, 3, { region: { x: 34, y: 0, w: 32, h: 100 } })],
    over: (t) => <g opacity={Math.min(1, t * 2)}><path d="M54.7 0 H105.3 V11 H54.7 Z M54.7 68 H105.3 V90 H54.7 Z M96 40 H105.3 V68 H96 Z" fill="#ff4d4d" fillOpacity={0.5} /><rect x={55.5} y={11.5} width={40} height={56} fill="none" stroke="#fff" strokeWidth={0.9} strokeDasharray="3 2" /></g>,
  },
  "before-after-format": { says: "A quick before, the turn, and a long after.", seconds: 3.6, poster: 1.4, shots: [shot("Before", "plain", "city", 0, 1.5, { effects: { look: "bleach", brightness: -20 } }), shot("After", "a", "city", 1.1, 3.6, { at: (t) => t + 1.1, effects: { look: "vivid" }, in: { type: "wipe", durationInFrames: 12 } })] },
  "loop-ending": { says: "The last frame leads straight into the first.", seconds: 2.4, poster: 0.6, shots: [shot("Where does it start?", "a", "ball", 0, 2.4, { at: (t) => t, frame: MIDDLE })] },
  "last-frame-join": sequence("The next clip starts on the exact frame where the last one ended.", [["Clip 1", "a", "dusk", 1.6], ["Clip 2", "b", "dusk", 1.8, { at: (t) => t + 1.6 }]], {
    notes: [[0, "Clip one."], [1.35, "This is its last frame."], [1.7, "Clip two carries on from it."]],
    over: (t) => (Math.abs(t - 1.6) < 0.25 ? <Spot x={walkAt(t)} y={64} /> : null),
  }),
  "ai-clip-trims": trimmed("Cut off the stiff start and the drifting end.", [block("stiff", "dusk", "plain", 0, 0.9, 0), block("good", "dusk", "a", 0.9, 3.1, 0.9), block("drift", "blocks", "plain", 3.1, 4.2)], [block("good", "dusk", "a", 0, 2.2, 0.9)], "good", ["Stiff at first, and it falls apart at the end.", "Both ends go.", "The good part is left."]),
  "clip-handles": { ...joined("fade", { seconds: 1 }), says: "The overlap uses footage beyond the cut, so ask for extra at both ends.", slow: undefined },
};
