import "server-only";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { hasScribe, transcribeWords } from "@/lib/ai/scribe";
import { transcribeMedia } from "@/lib/ai/transcribe";
import { db } from "@/lib/db";
import { createProjectFromTimelineForUser } from "@/lib/editor/projects";
import { renderEditProject } from "@/lib/editor/render";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { toDataUrl } from "@/lib/storage/s3";
import { saveVideoForJob } from "@/lib/videos";
import { STUDIO_VOICE_ID } from "@/lib/voice/constants";
import { speakScriptWithWords } from "@/lib/voice/speak";
import type { TimedWord } from "../captions";
import { withRenderSlot } from "../compose/render-slot";
import { withUploadFile } from "../compose/upload-file";
import { FootageStopped, voiceMediaKey } from "../footage";
import { markVideoJobProgress, transitionVideoJob } from "../jobs";
import { putVideoMedia, readVideoMedia } from "../media-store";
import { resolveJobPreset } from "../mode-prepare";
import { FPS, type ScenePlan } from "../schema";
import { parseScript } from "../script-markup";
import { isStillRunning, readyRecord, titleFromPrompt, type JobInput } from "../worker-support";
import { graphicText } from "./graphic";
import { MAX_GRAPHICS_SECONDS, RECORDING_PROMPT } from "./options";
import { designScenes } from "./plan";
import { enforceScenes, type PlannedScene, type SuggestedScene } from "./rules";
import { notesByWord, spokenLines, spreadWords } from "./speech";
import { themeForPreset, withColors, type AskedColors } from "./theme";
import { buildGraphicsTimeline } from "./timeline";

const execFileAsync = promisify(execFile);

const DESIGN_FROM = 25;
const RENDER_FROM = 60;
const RENDER_TO = 98;

/** What an earlier run of this job already finished and paid for. */
interface GraphicsProgress {
  words: TimedWord[];
  seconds: number;
  /** The design as the model returned it. The rules run on it again each time. */
  scenes: SuggestedScene[];
  /** Colors the directions asked for. */
  colors?: AskedColors;
}

const readProgress = (artifacts: unknown): GraphicsProgress => {
  const saved = (artifacts as { graphics?: Partial<GraphicsProgress> } | null)?.graphics;
  return {
    words: Array.isArray(saved?.words) ? saved.words : [],
    seconds: typeof saved?.seconds === "number" ? saved.seconds : 0,
    scenes: Array.isArray(saved?.scenes) ? saved.scenes : [],
    ...(saved?.colors ? { colors: saved.colors } : {}),
  };
};

const remember = async (jobId: string, progress: GraphicsProgress) => {
  const job = await db.videoJob.findUnique({ where: { id: jobId }, select: { artifacts: true } });
  const current =
    job?.artifacts && typeof job.artifacts === "object" && !Array.isArray(job.artifacts)
      ? (job.artifacts as Record<string, unknown>)
      : {};
  await db.videoJob.update({
    where: { id: jobId },
    data: { artifacts: { ...current, graphics: JSON.parse(JSON.stringify(progress)) } },
  });
};

/** The recording's sound, at a quality to keep, and when each of its words is said. */
const listen = (userId: string, key: string) =>
  withUploadFile(userId, key, async (source, dir) => {
    const probe = await probeFile(source);
    if (!probe.hasAudio) throw new Error("That recording has no sound.");
    if (probe.durationSec > MAX_GRAPHICS_SECONDS + 1) {
      throw new Error(`That recording is longer than ${MAX_GRAPHICS_SECONDS} seconds. Trim it first.`);
    }
    const voice = path.join(dir, "voice.mp3");
    const speech = path.join(dir, "speech.mp3");
    const convert = (args: string[]) => execFileAsync("ffmpeg", ["-loglevel", "error", "-y", "-i", source, "-vn", ...args], { timeout: 120_000 });
    await convert(["-ar", "44100", "-b:a", "192k", voice]);
    await convert(["-ac", "1", "-ar", "16000", "-b:a", "64k", speech]);
    const [audio, small, voiceProbe] = await Promise.all([readFile(voice), readFile(speech), probeFile(voice)]);
    const seconds = voiceProbe.durationSec > 0 ? voiceProbe.durationSec : probe.durationSec;
    const bytes = new Uint8Array(small);
    let words: TimedWord[] = [];
    if (hasScribe()) {
      try {
        words = (await transcribeWords(bytes)).words;
      } catch (error) {
        // Silence is an answer, not a failure to work around.
        if (error instanceof Error && error.message.startsWith("No speech")) throw error;
        console.error("Word-level transcription failed. Falling back to an untimed transcript.", error);
      }
    }
    if (words.length === 0) words = spreadWords(await transcribeMedia(toDataUrl(bytes, "audio/mpeg"), "audio/mpeg"), 0, seconds);
    if (words.length === 0) throw new Error("No speech was found in that recording.");
    return { audio: new Uint8Array(audio), words, seconds };
  });

const planFor = (title: string, scenes: readonly PlannedScene[]): ScenePlan => ({
  title,
  scenes: scenes.map((scene) => ({
    type: "footage" as const,
    headline: graphicText(scene.graphic).slice(0, 80) || title,
    narration: scene.say,
    factIds: [],
    quote: null,
    durationSec: Math.min(12, Math.max(2, Number((scene.frames / FPS).toFixed(2)))),
  })),
});

/**
 * Motion Graphics from a voice. The voice comes first: a recording is used as it is, and a script is
 * read word for word. Every word is timed, Opus designs what is on screen while each one is said,
 * and the result is drawn over the voice and opened as an edit.
 */
export const composeGraphics = async (userId: string, jobId: string, input: JobInput) => {
  const job = await db.videoJob.findFirst({ where: { id: jobId, userId }, select: { artifacts: true } });
  const progress = readProgress(job?.artifacts);
  const voiceKey = voiceMediaKey(jobId);
  const recording = input.mediaKey;
  const lines = recording ? [] : spokenLines(parseScript(input.prompt));

  if (progress.words.length === 0 || !(await readVideoMedia(voiceKey))) {
    if (!(await markVideoJobProgress(jobId, "script", 8))) return;
    const take = recording
      ? await listen(userId, recording)
      : await speakScriptWithWords(userId, input.characterId ?? STUDIO_VOICE_ID, lines, input.voiceId);
    if (!take) throw new Error("Pick a voice to read the script.");
    await putVideoMedia(voiceKey, take.audio, "audio/mpeg");
    progress.words = take.words.map(({ text, start, end }) => ({ text, start, end }));
    progress.seconds = take.seconds;
    progress.scenes = [];
    await remember(jobId, progress);
  }
  if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();

  const notes = recording && input.prompt !== RECORDING_PROMPT ? input.prompt : "";
  const direction = [notes, input.visualDirection ?? ""].filter(Boolean).join("\n");
  const preset = await resolveJobPreset({
    userId,
    prompt: recording ? progress.words.map((word) => word.text).join(" ") : input.prompt,
    mode: input.mode,
    engine: "motion",
    presetId: input.presetId,
    visualDirection: input.visualDirection,
  });
  if (progress.scenes.length === 0) {
    if (!(await markVideoJobProgress(jobId, "script", DESIGN_FROM))) return;
    const design = await designScenes({
      words: progress.words,
      seconds: progress.seconds,
      format: input.format,
      notes: notesByWord(lines),
      direction,
      look: preset ? [preset.name, preset.motionNotes].filter(Boolean).join(". ") : "",
    });
    progress.scenes = design.scenes;
    progress.colors = design.colors;
    await remember(jobId, progress);
  }

  const scenes = enforceScenes({
    words: progress.words,
    scenes: progress.scenes,
    seconds: progress.seconds,
    theme: withColors(themeForPreset(preset), progress.colors),
    script: [recording ? notes : input.prompt, input.visualDirection ?? ""].join(" "),
  });
  const timeline = buildGraphicsTimeline({ jobId, format: input.format, scenes, seconds: progress.seconds });
  if (!(await markVideoJobProgress(jobId, "render", RENDER_FROM))) return;
  await withRenderSlot(() => renderEditProject(userId, jobId, timeline, { from: RENDER_FROM, to: RENDER_TO }));
  if (!(await isStillRunning(userId, jobId))) throw new FootageStopped();

  const title = titleFromPrompt(recording ? progress.words.slice(0, 12).map((word) => word.text).join(" ") : (lines[0]?.say ?? input.prompt));
  const length = Math.max(2, Math.round(progress.seconds));
  const record = readyRecord(jobId, input, planFor(title, scenes), length, false);
  await saveVideoForJob(userId, record);
  const project = await createProjectFromTimelineForUser(userId, { title, format: input.format, timeline, sourceVideoId: jobId });
  await saveVideoForJob(userId, { ...record, editProjectId: project.id });
  if (!(await isStillRunning(userId, jobId))) return;
  await markVideoJobProgress(jobId, "finalize", 100);
  await transitionVideoJob(jobId, "succeeded", { outputUrl: `/api/videos/${jobId}/file`, error: null });
};
