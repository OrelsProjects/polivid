import "server-only";
import { generateText, Output } from "ai";
import { z } from "zod";
import { hasOpenRouterKey, MODEL, openrouter } from "@/lib/ai/openrouter";
import { filmSecondsFor } from "./shot-plan";
import { continuesNote, MAX_SKIT_HOLD, MAX_SKIT_SHOT, MAX_SKIT_SOUND, skitBeats, spokenShotSeconds, type SkitBeat, type SkitPlanShot } from "./skit";
import { countWords, WORDS_PER_SECOND } from "./stills";

export class SkitPlanError extends Error {}

const PlanSchema = z.object({
  shots: z.array(
    z.object({
      shot: z.string(),
      hold: z.number(),
      sound: z.string(),
      soundAt: z.number(),
    }),
  ),
});

/**
 * How the director plans a skit. The writer's notes and words stay theirs: the director turns each
 * beat into one filmable shot, times it, and decides whether it needs a sound.
 */
const instructions = (input: { target: number | null }) =>
  [
    "You direct short comedy skits for social video. Each beat of the script is filmed as one separate shot by an AI video model.",
    "Each beat's line is added to its shot for you, and the character says it on camera in their own voice, their mouth matching the words. Each shot is on screen exactly while its beat's line is heard. You write what the model films around the line.",
    "",
    "For every beat, in order, write:",
    "",
    "shot: the shot for the video model, in present tense, as these labelled lines, each on its own line and in this order. Video models follow labelled sections more closely than a paragraph, and they fill anything left open with something random, so leave nothing about position, movement or camera open:",
    "SCENE: one short line saying where this happens and what is there, only what the notes and lines imply. Write the same SCENE line, word for word, in every shot, unless a note moves the character somewhere new.",
    "FIRST FRAME: exactly where the character is and how: position in the place, pose, which way they face, what each hand holds. From the second shot on, this is word for word the END of the shot before.",
    "ACTION: what happens from the first frame to the last, as one clear action written from start position to end position. Name every point of contact (hand on the laptop lid, fingers round the scroll). Give movement weight: a push off the chair, a step, a stop. Each hand does at most one thing at a time.",
    "END: where the character is and how on the last frame: position, pose, facing, what each hand holds. The next shot starts here.",
    "CAMERA: shot size (wide, medium, close-up), whether the camera is locked off or handheld, and at most one named move (slow push-in, pan to follow, pull back). No zooms or speed ramps unless the note asks. Not every shot moves.",
    "DELIVERY: how the line is said, in a few words, from the note and the line (smug and slow, rushed and panicked, deadpan).",
    "",
    "- The writer's note for the beat is the heart of the shot. Keep everything it asks for and expand it into something filmable, with the props it needs (only what the note and line imply), and comic timing: the build, the payoff, the reaction. Reactions land half a beat late, and the last shot holds on its gag.",
    "- Show feelings through what the body does (a held breath, a slow blink, a frozen grin), not mood words.",
    "- The character says the beat's line during the shot, so keep their face visible and turned toward the camera for most of it: they talk while they act. Never have them face away, hide their mouth or leave the frame while the line is heard.",
    "- A beat with no note: give the character one simple physical action that goes with the line as they say it.",
    "- One thing leads to the next. Each shot opens exactly where the one before ended: same place, same pose, same props in hand. If the character moves somewhere new, show the move in the shot (they push back from the desk, stand up, walk to the shelf). Never jump to a new place or pose without it, unless the writer's note asks for a cut.",
    "- Big, clear, physical comedy reads best: exaggerated reactions, things going wrong, small victories.",
    "- Call the character by the name the writer uses, or 'the character'. Never describe their face, body, clothes, colours or art style: their pictures set that. Don't invent a lighting setup, film stock or colour grade: the look sets those.",
    "- Nobody but the character talks. No on-screen text, captions, letters, numbers or logos. No real people or brands.",
    "- Keep each shot under 150 words.",
    "",
    "- The shot lasts only as long as its line takes to say (given for each beat), so the action must fit in that time: one clear action for a short line, a small build and payoff for a longer one. Start the action in the first second.",
    "",
    `hold: seconds the shot stays on screen after its line, with no voice, from 0 to ${MAX_SKIT_HOLD}. The voice sets the length, so hold is 0 for almost every shot. Give a hold only when the writer's note or direction asks for one (a pause, a beat, a long stare, a reaction that plays out, "holds for 3 seconds")${input.target ? ", or to reach the length the writer asked for" : ""}. A pause the script already marks is added for you; don't add it again.`,
    input.target
      ? `The writer wants the whole skit to run about ${input.target} seconds. The lines take the time given for each beat; if that falls short, add holds where a reaction or a payoff earns the time. Never shorten a line.`
      : "",
    "",
    "sound: one short sound effect, only when a distinct physical event in the shot makes a sound that helps the joke land: a whoosh, a bonk, a door slam, a splash, applause. Leave it empty otherwise. Most shots have none. Never music, never speech or voices. One movement makes one sound; a plain cut gets none.",
    "soundAt: seconds into the shot when that event happens, the frame of contact or the fastest moment of the move, never earlier. It must fall inside the shot's time. 0 when there is no sound.",
    "",
    "Follow the writer's direction for the look and the pace. Fast paced means quick, snappy action and no holds. Slow or cinematic means calmer camera moves and longer reactions.",
    "Return exactly one shot per beat, in the same order.",
  ].join("\n");

/** Seconds a beat's line takes to say, about, before the voice is read. */
const sayingSeconds = (say: string) => Math.max(1, Math.ceil(countWords(say) / WORDS_PER_SECOND));

/**
 * The length a shot is filmed and priced at: its line, the script's pause after it, and its hold. A model
 * that says the line itself gets the time it needs to say it unhurried and act around it.
 */
const plannedSeconds = (beat: SkitBeat, hold: number, durations: readonly number[], speaks = false) =>
  filmSecondsFor(
    Math.ceil(speaks ? spokenShotSeconds(beat.say, beat.pause, hold) : countWords(beat.say) / WORDS_PER_SECOND + beat.pause + hold),
    durations,
  );

/** Seconds into a shot its sound happens, to a tenth, inside the shot; a missing or negative value is the start. */
const soundAtOf = (value: number, shotSeconds: number) =>
  Number.isFinite(value) ? Math.min(Math.max(0, shotSeconds - 0.3), Math.max(0, Math.round(value * 10) / 10)) : 0;

const holdOf = (value: number) => (Number.isFinite(value) ? Math.min(MAX_SKIT_HOLD, Math.max(0, Math.round(value * 2) / 2)) : 0);

/**
 * Plans a skit: one full shot per beat of the script, its length and its sound. The beats and their
 * words come from the script and never change; only how each is filmed is planned.
 */
export const planSkit = async (input: {
  script: string;
  durations: readonly number[];
  direction?: string;
  /** Seconds the whole skit should run, or null to leave it to the plan. */
  target?: number | null;
  /** The drawn look, if any, so the shots fit it. */
  lookName?: string | null;
  /** Whether the video model says the lines itself, at its own pace. */
  speaks?: boolean;
  /**
   * These beats carry on a video already filmed: the first shot starts on its last frame. `after` is
   * what that frame shows, when it's known.
   */
  continues?: { after?: string } | null;
}): Promise<SkitPlanShot[]> => {
  const beats = skitBeats(input.script, input.durations);
  if (beats.length === 0) throw new SkitPlanError("Write the words to say.");
  if (!hasOpenRouterKey()) {
    // No planner available: film each beat as written, as long as its words take.
    return beats.map((beat) => ({
      shot: beat.show ? `ACTION: ${beat.show}` : "ACTION: the character acts out their line as they say it.",
      seconds: plannedSeconds(beat, 0, input.durations, input.speaks),
      hold: 0,
      sound: "",
    }));
  }
  const target = input.target ?? null;
  const prompt = [
    input.direction?.trim() ? `The writer's direction:\n${input.direction.trim()}` : "The writer gave no direction.",
    input.lookName ? `Look: the character is drawn in this style: ${input.lookName}.` : "",
    input.continues ? continuesNote(input.continues.after) : "",
    "Beats:",
    ...beats.map(
      (beat, index) =>
        `${index + 1}. Note: ${beat.show || "(none)"}\n   Line read over it: "${beat.say}"\n   Saying it takes about ${input.speaks ? Math.ceil(spokenShotSeconds(beat.say)) : sayingSeconds(beat.say)} seconds.${beat.pause > 0 ? ` The script holds a ${beat.pause}-second pause after it.` : ""}`,
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
  let output: z.infer<typeof PlanSchema>;
  try {
    const result = await generateText({
      model: openrouter().chat(MODEL),
      instructions: instructions({ target }),
      prompt,
      output: Output.object({ schema: PlanSchema, name: "skitPlan" }),
    });
    output = result.output;
  } catch (error) {
    console.error("Could not plan the skit.", error);
    throw new SkitPlanError("Couldn't plan the skit. Try again.");
  }
  if (output.shots.length !== beats.length) throw new SkitPlanError("Couldn't plan the skit. Try again.");
  return beats.map((beat, index) => {
    const planned = output.shots[index]!;
    const hold = holdOf(planned.hold);
    // The voice sets the real length when it's read; this is what the shot is priced at.
    const seconds = plannedSeconds(beat, hold, input.durations, input.speaks);
    return {
      shot: planned.shot.trim().slice(0, MAX_SKIT_SHOT) || beat.show || beat.say,
      seconds,
      hold,
      sound: planned.sound.trim().slice(0, MAX_SKIT_SOUND),
      ...(planned.sound.trim() ? { soundAt: soundAtOf(planned.soundAt, seconds) } : {}),
    };
  });
};
