/**
 * A skit: the writer's character acts the script out, one short filmed shot per beat, while the
 * character's own voice reads the script word for word over the shots.
 *
 * - A `[note]` says what the character does, and is never read. It steers every sentence up to the
 *   next note, so "[slips on paper] Ouch. Three drafts, gone." is one shot of the slip, not a slip
 *   and then a talking face. A shot that would run longer than the model films keeps its own beat.
 * - With no notes at all, each sentence is a beat, and shows the character acting out its line.
 * - A very short beat with no note is joined to a neighbour, since a shot can't be shorter than the
 *   model's shortest clip. A beat with a note keeps its own shot: that's the gag.
 *
 * Nothing here touches the network, so the price and the filmed video plan the same beats.
 */
import { NO_ON_SCREEN_TEXT } from "./on-screen-text";
import { AUTO_PRESET_ID, presetById, type GenerationPreset } from "./presets";
import { clampPause, pauseSeconds, tidy } from "./script-markup";
import { countWords, WORDS_PER_SECOND } from "./stills";
import { filmSecondsFor } from "./shot-plan";

/** More shots than this gets too choppy to follow, and each one costs a clip. */
export const MAX_SKIT_BEATS = 12;

export interface SkitBeat {
  /** The words read aloud over this shot. */
  say: string;
  /** What the writer asked the character to do here. Empty means: act out the line. */
  show: string;
  /** Seconds of silence the script holds after the line, from its pauses. */
  pause: number;
  /** How long the shot runs, a length the model can film. */
  seconds: number;
}

interface Piece {
  say: string;
  show: string;
  pause: number;
}

const SENTENCE_END = /(?<=[.!?…]["'”’)]*)\s+/;
/** A pause, a note, or a break tag, kept as its own token when a line is split. */
const MARK = /(<\s*break\b[^>]*>|\[[^[\]]*\])/i;
const IS_PAUSE = /^(<\s*break\b[^>]*>|\[\s*pause\b[^[\]]*\])$/i;
/** Punctuation that ends the sentence before a note. A straight quote right before a word opens the next line instead. */
const LEADING_PUNCTUATION = /^(?:[.,!?;:…”’)]|["'](?![\p{L}\p{N}]))+/u;

const sentencesOf = (text: string) =>
  tidy(text)
    .split(SENTENCE_END)
    .map((part) => part.trim())
    .filter(Boolean);

const addShow = (piece: Piece, notes: readonly string[]) => {
  piece.show = [piece.show, ...notes].filter(Boolean).join("; ");
};

/**
 * The script as spoken pieces, in order. A note steers the sentence that comes right after it on
 * its line; a note with nothing after it steers the sentence before it. Pauses add silence to the
 * piece they follow. The spoken words come out exactly as `spokenScript` reads them.
 */
const piecesOf = (script: string): Piece[] => {
  const pieces: Piece[] = [];
  let carried: string[] = [];
  for (const line of script.split(/\r?\n/)) {
    const startOfLine = pieces.length;
    let pending: string[] = [...carried];
    carried = [];
    for (const token of line.split(MARK)) {
      if (!token.trim()) continue;
      if (IS_PAUSE.test(token.trim())) {
        const last = pieces.at(-1);
        if (last) last.pause = clampPause(last.pause + pauseSeconds(token));
        continue;
      }
      if (MARK.test(token) && token.trim().startsWith("[")) {
        const note = tidy(token.trim().slice(1, -1));
        if (note) pending.push(note);
        continue;
      }
      let text = tidy(token);
      const last = pieces.at(-1);
      // Punctuation right after a note ends the sentence before it, the way the script is read, and
      // a note inside that sentence ("Hello [waves].") steers it.
      const lead = LEADING_PUNCTUATION.exec(text)?.[0] ?? "";
      if (lead && last) {
        last.say = `${last.say}${lead}`;
        if (pending.length > 0) addShow(last, pending);
        pending = [];
        text = text.slice(lead.length).trim();
      }
      for (const say of sentencesOf(text)) {
        pieces.push({ say, show: pending.join("; "), pause: 0 });
        pending = [];
      }
    }
    if (pending.length === 0) continue;
    // Notes at the end of a line belong to that line's last sentence, or wait for the next line's.
    if (pieces.length > startOfLine) addShow(pieces.at(-1)!, pending);
    else carried = pending;
  }
  if (carried.length > 0 && pieces.length > 0) addShow(pieces.at(-1)!, carried);
  return pieces;
};

const spokenSeconds = (piece: Piece) => countWords(piece.say) / WORDS_PER_SECOND + piece.pause;

const join = (first: Piece, second: Piece): Piece => ({
  say: `${first.say} ${second.say}`.trim(),
  show: [first.show, second.show].filter(Boolean).join("; "),
  pause: first.pause + second.pause,
});

/** Joins the pair of neighbours with the fewest words, the way scripts are merged elsewhere. */
const mergeSmallestPair = (pieces: Piece[]) => {
  let at = 0;
  let fewest = Number.POSITIVE_INFINITY;
  for (let index = 0; index < pieces.length - 1; index += 1) {
    const words = countWords(pieces[index]!.say) + countWords(pieces[index + 1]!.say);
    if (words < fewest) {
      fewest = words;
      at = index;
    }
  }
  pieces.splice(at, 2, join(pieces[at]!, pieces[at + 1]!));
};

/**
 * Joins one very short beat with no note to its shorter neighbour, so a shot isn't mostly silence.
 * False when there is none left to join.
 */
const mergeOneShort = (pieces: Piece[], tooShort: number) => {
  const at = pieces.findIndex((piece) => !piece.show && spokenSeconds(piece) < tooShort);
  if (at < 0 || pieces.length < 2) return false;
  const before = at > 0 ? pieces[at - 1]! : null;
  const after = at < pieces.length - 1 ? pieces[at + 1]! : null;
  const withBefore = before && (!after || spokenSeconds(before) <= spokenSeconds(after));
  if (withBefore) pieces.splice(at - 1, 2, join(before, pieces[at]!));
  else pieces.splice(at, 2, join(pieces[at]!, after!));
  return true;
};

/**
 * Joins each sentence with no note to the noted beat before it, so a note covers its whole stretch
 * of the script. Sentences before the first note keep their own beats, and a join that would run
 * longer than `longest` seconds is skipped.
 */
const foldIntoNotes = (pieces: Piece[], longest: number) => {
  const folded: Piece[] = [];
  let noted = false;
  for (const piece of pieces) {
    const last = folded.at(-1);
    if (piece.show) noted = true;
    else if (noted && last && spokenSeconds(join(last, piece)) <= longest) {
      folded[folded.length - 1] = join(last, piece);
      continue;
    }
    folded.push(piece);
  }
  return folded;
};

/** The script's beats, each with the length of the shot that films it. */
export const skitBeats = (script: string, durations: readonly number[]): SkitBeat[] => {
  const longest = durations.length > 0 ? Math.max(...durations) : Number.POSITIVE_INFINITY;
  const pieces = foldIntoNotes(piecesOf(script), longest);
  if (pieces.length === 0) return [];
  const shortest = durations.length > 0 ? Math.min(...durations) : 1;
  // Under half the shortest shot, a line on its own would be mostly silence.
  while (mergeOneShort(pieces, shortest / 2));
  while (pieces.length > MAX_SKIT_BEATS) mergeSmallestPair(pieces);
  return pieces.map((piece) => ({
    say: piece.say,
    show: piece.show,
    pause: piece.pause,
    seconds: filmSecondsFor(Math.ceil(spokenSeconds(piece)), durations),
  }));
};

/** One beat of a planned skit: the full shot the video model films, how long it runs, and its sound. */
export interface SkitPlanShot {
  /** The shot, written out in full for the video model. */
  shot: string;
  /** How long the shot runs, a length the model can film. */
  seconds: number;
  /**
   * Seconds the shot stays on after its line and the script's pauses, with no voice: only when the
   * writer asked for a beat, a reaction or a longer skit. Usually 0, so the voice sets the length.
   */
  hold?: number;
  /** The one sound effect this shot keeps, or empty: the shot is silent under the voice. */
  sound: string;
  /** Seconds into the shot the sound effect happens, so it lands on its frame. */
  soundAt?: number;
}

export const MAX_SKIT_SHOT = 1200;
export const MAX_SKIT_SOUND = 120;
/** The longest silent hold one shot gets. */
export const MAX_SKIT_HOLD = 10;

/** What a skit's voice reads, beat by beat, with the silence after each line. */
export const skitVoiceLines = (beats: readonly SkitBeat[], plan?: readonly { hold?: number }[] | null) =>
  beats.map((beat, index) => ({
    say: beat.say,
    after: beat.pause + Math.min(MAX_SKIT_HOLD, Math.max(0, plan?.[index]?.hold ?? 0)),
  }));

/** Why a plan can't film this script, or null when it can. The plan must have a shot for every beat. */
export const skitPlanProblem = (plan: readonly SkitPlanShot[], script: string, durations: readonly number[]) => {
  const beats = skitBeats(script, durations);
  if (plan.length !== beats.length) return "The script changed since the plan. Plan it again.";
  if (plan.some((shot) => !shot.shot.trim())) return "Every shot needs a description.";
  if (durations.length > 0 && plan.some((shot) => !durations.includes(shot.seconds))) return "A shot is a length the model can't film. Plan it again.";
  return null;
};

/** The cuts a planned skit is filmed and priced as. */
export const skitPlanCuts = (plan: readonly SkitPlanShot[]) =>
  plan.map((shot) => ({ seconds: shot.seconds, camera: "", action: shot.shot.slice(0, 400) }));

/** True when any shot of the plan keeps a sound, so the clips' sound is mixed under the voice. */
export const skitPlanHasSound = (plan: readonly { sound: string }[] | null | undefined) => Boolean(plan?.some((shot) => shot.sound.trim()));

/** The cuts a skit is filmed and priced as: one per beat. */
export const skitCuts = (script: string, durations: readonly number[]) =>
  skitBeats(script, durations).map((beat) => ({ seconds: beat.seconds, camera: "", action: beat.show || beat.say }));

/** Seconds the finished skit runs: every shot, back to back. */
export const skitSeconds = (beats: readonly SkitBeat[]) => beats.reduce((sum, beat) => sum + beat.seconds, 0);

/** The drawn looks a skit offers. */
export const SKIT_LOOKS = ["retro-cartoon", "pixar", "claymation", "pixel-art", "ultra-realism"] as const;
export type SkitDrawnLook = (typeof SKIT_LOOKS)[number];
/** Films the character exactly as their pictures look, photo or drawing. */
export const SKIT_OWN_LOOK = "own";
/** Draws a photo in the default look, and keeps a character that's already drawn as it is. */
export const SKIT_AUTO_LOOK = "auto";
export const SKIT_LOOK_CHOICES = [SKIT_AUTO_LOOK, SKIT_OWN_LOOK, ...SKIT_LOOKS] as const;
export type SkitLook = (typeof SKIT_LOOK_CHOICES)[number];
export const DEFAULT_SKIT_LOOK: SkitDrawnLook = "retro-cartoon";

/** The look a skit asked for, from its preset id. Unset and Auto are "auto"; null means it isn't a skit look. */
export const skitLookOf = (presetId: string | null | undefined): SkitLook | null => {
  const id = presetId?.trim() ?? "";
  if (!id || id === AUTO_PRESET_ID || id === SKIT_AUTO_LOOK) return SKIT_AUTO_LOOK;
  return (SKIT_LOOK_CHOICES as readonly string[]).includes(id) ? (id as SkitLook) : null;
};

/** True when a skit with this look may draw the character first, which costs one picture. */
export const skitMayDrawCharacter = (look: SkitLook | null) => look !== SKIT_OWN_LOOK;

/** The drawn look's preset, or null for the character's own look. */
export const skitLookPreset = (look: SkitDrawnLook): GenerationPreset => presetById(look)!;

/**
 * The one picture of the character every shot is filmed from, in the skit's drawn look. Only the
 * look changes: who they are, their colours and their outfit stay, so the writer still sees their
 * character. A plain background keeps the picture about the character alone.
 */
export const skitCharacterPrompt = (look: GenerationPreset) =>
  [
    `Redraw the character from the subject reference pictures as one full-body picture in this art style: ${look.promptFragment}`,
    "Keep who they are: face, hair, colours, outfit and proportions, so they are instantly recognisable as the same character.",
    "One character only, standing, plain light background.",
    "No text, letters, logos or watermarks.",
  ].join("\n");

/**
 * How a skit's character speaks their line on camera, by what the video model can do. The voice is
 * always made inside the clip when the model makes sound, so lips, voice and sounds come out together:
 * - reference: the model says the line itself, hearing the character's own reading of it as a guide
 *   for voice and timing.
 * - aloud: the model says the line itself from the words alone.
 * Either way the speech is then changed into the character's voice, keeping its timing.
 * - mouthed: the model makes no sound, so the character mouths the line and the voice is laid on.
 */
export type SkitSpeech = "reference" | "aloud" | "mouthed";

/** An unhurried speaking pace, for a model that says the line itself at its own speed. */
export const SPOKEN_WORDS_PER_SECOND = 2;
/** Time around the line for the shot's action to play out. */
export const SPOKEN_ACTION_SEC = 1;

/**
 * Seconds a shot needs when the model says the line itself: the words at an unhurried pace, the action
 * around them, the script's pause and any hold. The shot is filmed this long and cut once the line is done.
 */
export const spokenShotSeconds = (say: string, pause = 0, hold = 0) =>
  countWords(say) / SPOKEN_WORDS_PER_SECOND + SPOKEN_ACTION_SEC + pause + hold;

export const skitSpeechFor = (
  model: { referenceAudio?: boolean; audio: boolean; noFrameWithReferences?: boolean } | null | undefined,
): SkitSpeech =>
  // A model that drops references when a shot starts on a frame never hears the line, so it reads it.
  model?.referenceAudio && !model.noFrameWithReferences ? "reference" : model?.audio ? "aloud" : "mouthed";

/** Video models add lines, voices and mouths unless the count is stated outright. */
const ONE_VOICE = "Exactly one spoken line in this shot, nothing else spoken. Only the character's lips move. No offscreen voices.";
/**
 * A model that makes the sound itself can lay the line over the picture as narration while the face only
 * acts, most often when the beat gives the face a lot to do. Saying who speaks, and when, keeps it on the lips.
 */
const ON_CAMERA =
  "The character speaks this line on camera, starting within the first half second: their mouth forms every word as it is heard, while the action and expressions play out. Never a voice-over or narration.";
const FACE_VISIBLE = "Keep their face visible and turned toward the camera for most of the shot.";
/** Busy hands are where video models add a third arm. */
const BODY = "The character has exactly two hands, each doing at most one thing at a time. No extra hands, arms or limbs, no fused or deformed hands.";

/** When in the shot its sound effect happens, in words for the model. */
const soundMoment = (soundAt?: number) =>
  typeof soundAt === "number" && Number.isFinite(soundAt) ? `at ${Math.max(0, soundAt).toFixed(1)}s` : "at the moment it happens";

const speakingLines = (speech: SkitSpeech, say: string, planned: { sound: string; soundAt?: number } | null) => {
  const delivery = planned ? ", as DELIVERY describes" : "";
  if (speech === "mouthed") return [`DIALOGUE: The character says this line as they act${delivery}: "${say}"`, ONE_VOICE, FACE_VISIBLE];
  const sound = planned?.sound.trim() ?? "";
  return [
    `DIALOGUE: The character says this line out loud, word for word, and nothing else${delivery}: "${say}"`,
    speech === "reference"
      ? "The reference audio is the character saying this line: speak it in that voice, with its words and timing, lip-synced from the first frame."
      : "",
    ON_CAMERA,
    ONE_VOICE,
    FACE_VISIBLE,
    sound
      ? `AUDIO: the line, and only this sound effect ${soundMoment(planned?.soundAt)}: ${sound}. No music, no other voices.`
      : "AUDIO: only the line. No music, no other voices or sounds.",
  ];
};

/**
 * What one shot films, in labelled sections: video models follow a sectioned brief more closely than
 * a paragraph. The character is whoever the reference pictures show, kept exactly as they look there,
 * in their art style. A drawn look names its style too, so the scene matches the character. Nothing
 * else is added: no setting, no mood.
 */
export const skitShotPrompt = (input: {
  beat: SkitBeat;
  pictures: number;
  direction?: string;
  look?: GenerationPreset | null;
  /** The shot as the skit's plan wrote it, in place of the beat's note. */
  planned?: { shot: string; sound: string; soundAt?: number } | null;
  /** How the line is spoken, from what the model can do. Aloud when not given. */
  speech?: SkitSpeech;
}) => {
  const label = input.pictures > 1 ? `Images 1-${input.pictures} show` : "Image 1 shows";
  const planned = input.planned?.shot.trim() ? input.planned : null;
  return [
    "One continuous shot. Film only this beat. The action is already underway on the first frame: no empty opening frame.",
    planned
      ? planned.shot.trim()
      : input.beat.show
        ? `ACTION: ${input.beat.show}`
        : "ACTION: the character acts out their line as they say it.",
    ...speakingLines(input.speech ?? "aloud", input.beat.say, planned),
    input.direction?.trim() ? `DIRECTION: ${input.direction.trim()}` : "",
    input.look ? `STYLE, for the character and the whole scene: ${input.look.promptFragment}` : "",
    input.pictures > 0 ? `${label} the character. Keep their exact look and art style.` : "",
    BODY,
    NO_ON_SCREEN_TEXT,
  ]
    .filter(Boolean)
    .join("\n");
};

/** Why a character can't act in a skit, in words to show, or null when it can. */
export const skitCharacterProblem = (character: { imageKey: string | null; providerVoiceId: string | null } | null) => {
  if (!character || !character.imageKey) return "Pick a character that has a picture.";
  if (!character.providerVoiceId) return "This character has no voice yet. Give it a voice to make a skit.";
  return null;
};

/** Tells the planner the beats carry on a filmed video, starting on its last frame. */
export const continuesNote = (after?: string) =>
  [
    "These beats continue a video that is already filmed. Shot 1 starts exactly on that video's last frame: same place, same light, the character in the same spot and pose.",
    after?.trim()
      ? `That last frame shows: ${after.trim()}\nShot 1's FIRST FRAME repeats this word for word, and its SCENE is that same place.`
      : "Shot 1's FIRST FRAME is that last frame as it is: write it as the character exactly where the video left them, without inventing a new place.",
  ].join("\n");
