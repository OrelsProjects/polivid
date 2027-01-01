import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { openBrowser, renderFrames, renderMedia, selectComposition } from "@remotion/renderer";
import { db } from "@/lib/db";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { deleteStoredVideoFiles } from "@/lib/video/media-store";
import { markVideoJobProgress, transitionVideoJob } from "@/lib/video/jobs";
import { dimensionsFor, FPS } from "@/lib/video/schema";
import { isStillRunning, renderInTurn } from "@/lib/video/worker-support";
import { findBeats } from "./beats";
import { chromeForRender } from "./chrome-executable";
import { getProjectForUser } from "./projects";
import { assetUrlsFor, remotionBundle } from "./render";
import {
  EDIT_REVIEW_MODE,
  framesToReview,
  mediaFrames,
  mediaTimeline,
  readLoudness,
  readShotChanges,
  readStretches,
  sheetLayout,
  soundsBetween,
  type ReviewFrame,
  type ReviewRequest,
  type ReviewResult,
} from "./review";
import { clearReviewFiles, readReviewRequest, savePictures, saveReviewResult } from "./review-store";
import { timelineDurationInFrames, type Timeline } from "./schema";

const execFileAsync = promisify(execFile);
const FFMPEG = { timeout: 5 * 60_000, maxBuffer: 64 * 1024 * 1024 };
/** Reviews kept for each person. Older ones are only of edits that have moved on. */
const KEEP = 8;
/** Rhythm is settled well before this, and a long song would take long to read. */
const BEAT_SECONDS = 150;
const BEAT_RATE = 11_025;


const ffmpegLog = async (args: string[]) => (await execFileAsync("ffmpeg", ["-hide_banner", "-nostats", ...args], FFMPEG)).stderr;

/** Draws the frames with their times on them, and lays them out on as few sheets as stay readable. */
const drawSheets = async (timeline: Timeline, assetUrls: Record<string, string>, frames: readonly ReviewFrame[], dir: string) => {
  const layout = sheetLayout(timeline.format);
  const { width } = dimensionsFor(timeline.format);
  const serveUrl = await remotionBundle();
  const inputProps = { timeline, assetUrls, labels: Object.fromEntries(frames.map(({ frame, label }) => [frame, label])) };
  const browser = await openBrowser("chrome", { browserExecutable: await chromeForRender() });
  const drawn = new Map<number, Buffer>();
  try {
    const composition = await selectComposition({ serveUrl, id: "Timeline", inputProps, puppeteerInstance: browser });
    await renderFrames({
      composition,
      serveUrl,
      inputProps,
      puppeteerInstance: browser,
      imageFormat: "jpeg",
      jpegQuality: 82,
      scale: layout.width / width,
      outputDir: null,
      frames: frames.map(({ frame }) => frame),
      concurrency: 2,
      onStart: () => undefined,
      onFrameUpdate: () => undefined,
      onFrameBuffer: (buffer, frame) => void drawn.set(frame, buffer),
    });
  } finally {
    await browser.close({ silent: true }).catch(() => undefined);
  }
  const perSheet = layout.columns * layout.rows;
  const sheets: string[] = [];
  for (let start = 0; start < frames.length; start += perSheet) {
    const page = frames.slice(start, start + perSheet);
    const number = sheets.length;
    for (const [index, { frame }] of page.entries()) await writeFile(path.join(dir, `s${number}-${String(index).padStart(3, "0")}.jpg`), drawn.get(frame)!);
    const sheet = path.join(dir, `sheet-${number}.jpg`);
    const columns = Math.min(layout.columns, page.length);
    await execFileAsync(
      "ffmpeg",
      ["-loglevel", "error", "-y", "-framerate", "1", "-i", path.join(dir, `s${number}-%03d.jpg`), "-vf", `tile=${columns}x${Math.ceil(page.length / columns)}:padding=6:color=0x202020`, "-frames:v", "1", "-q:v", "4", sheet],
      FFMPEG,
    );
    sheets.push(sheet);
  }
  return sheets;
};

/** The mix as the export would have it, without drawing any picture. */
const renderSound = async (timeline: Timeline, assetUrls: Record<string, string>, range: { from: number; to: number }, output: string) => {
  const serveUrl = await remotionBundle();
  const inputProps = { timeline, assetUrls };
  const browserExecutable = await chromeForRender();
  const composition = await selectComposition({ serveUrl, id: "Timeline", inputProps, browserExecutable });
  await renderMedia({ composition, serveUrl, codec: "wav", outputLocation: output, inputProps, browserExecutable, frameRange: [range.from, range.to - 1] });
};

/** Loudness, silences and a picture of the sound, with a line at each cut. */
const measureSound = async (file: string, seconds: number, offsetSec: number, cutsSec: readonly number[], wave: string) => {
  const loudness = readLoudness(await ffmpegLog(["-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]), offsetSec);
  const silences = readStretches(await ffmpegLog(["-i", file, "-vn", "-af", "silencedetect=n=-38dB:d=0.25", "-f", "null", "-"]), "silence", seconds);
  const width = 1500;
  const place = (at: number) => Math.round((at / seconds) * width);
  const every = seconds > 120 ? 10 : seconds > 40 ? 5 : 1;
  const ticks = Array.from({ length: Math.floor(seconds / every) }, (_, index) => `drawbox=x=${place((index + 1) * every)}:y=250:w=2:h=30:color=white@0.7:t=fill`);
  const lines = cutsSec.slice(0, 80).map((at) => `drawbox=x=${place(at)}:y=0:w=2:h=280:color=yellow@0.8:t=fill`);
  await execFileAsync(
    "ffmpeg",
    [
      "-loglevel", "error", "-y", "-i", file,
      "-filter_complex",
      `[0:a]aformat=channel_layouts=mono,showwavespic=s=${width}x280:colors=0x4FC3F7:scale=sqrt[w];color=c=0x101010:s=${width}x280[b];[b][w]overlay=format=auto${[...ticks, ...lines].map((box) => `,${box}`).join("")}[v]`,
      "-map", "[v]", "-frames:v", "1", wave,
    ],
    FFMPEG,
  );
  const shifted = (stretches: ReturnType<typeof soundsBetween>) =>
    stretches.map(({ startSec, endSec }) => ({ startSec: Number((startSec + offsetSec).toFixed(2)), endSec: Number((endSec + offsetSec).toFixed(2)) }));
  return { ...loudness, silences: shifted(silences), sounding: shifted(soundsBetween(silences, seconds)) };
};

const beatsOf = async (file: string) => {
  const { stdout } = await execFileAsync(
    "ffmpeg",
    ["-loglevel", "error", "-t", String(BEAT_SECONDS), "-i", file, "-vn", "-ac", "1", "-ar", String(BEAT_RATE), "-f", "f32le", "-"],
    { ...FFMPEG, encoding: "buffer" },
  );
  return findBeats(new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength - (stdout.byteLength % 4))), BEAT_RATE);
};

const reviewEdit = async (userId: string, jobId: string, request: Extract<ReviewRequest, { of: "edit" }>, dir: string): Promise<ReviewResult> => {
  const project = await getProjectForUser(userId, request.projectId);
  if (!project) throw new Error("That edit was not found.");
  const { timeline } = project;
  const total = timelineDurationInFrames(timeline);
  const from = Math.min(total - 1, Math.max(0, request.from ?? 0));
  const to = Math.max(from + 1, Math.min(total, request.to ?? total));
  const frames = framesToReview(timeline, { from, to, frames: request.frames });
  const assetUrls = await assetUrlsFor(userId, timeline);
  const sheets = await drawSheets(timeline, assetUrls, frames, dir);
  await markVideoJobProgress(jobId, "render", 50);
  const audible = timeline.tracks.some((track) => !track.hidden && !track.muted && track.items.some((item) => (item.kind === "audio" || item.kind === "video") && item.volume > 0));
  const wave = path.join(dir, "wave.png");
  let sound: ReviewResult["sound"] = null;
  if (audible) {
    const mix = path.join(dir, "mix.wav");
    await renderSound(timeline, assetUrls, { from, to }, mix);
    const cuts = timeline.tracks.find((track) => track.kind === "visual")?.items.map((item) => (item.from - from) / FPS) ?? [];
    sound = await measureSound(mix, (to - from) / FPS, from / FPS, cuts.filter((at) => at > 0 && at < (to - from) / FPS), wave);
  }
  await savePictures(jobId, sheets, sound ? wave : null);
  return {
    of: "edit",
    name: project.title,
    version: project.version,
    startSec: Number((from / FPS).toFixed(2)),
    endSec: Number((to / FPS).toFixed(2)),
    sheets: sheets.length,
    frames: frames.map(({ frame, label }) => ({ atSec: Number((frame / FPS).toFixed(2)), label })),
    hasWave: Boolean(sound),
    ...(timeline.finish?.loudness ? { exportLoudness: timeline.finish.loudness } : {}),
    sound,
  };
};

const reviewMedia = async (userId: string, jobId: string, request: Extract<ReviewRequest, { of: "media" }>, dir: string): Promise<ReviewResult> => {
  const { kind, source, name } = request.asset;
  const unknown = { kind, source, name, durationInFrames: FPS, width: null, height: null };
  const url = (await assetUrlsFor(userId, { version: 1, format: "9:16", tracks: [], assets: [{ ...unknown, id: "media" }] }))["media"];
  if (!url) throw new Error("That file couldn't be read.");
  const probe = await probeFile(url);
  if (!(probe.durationSec > 0)) throw new Error("That file has no length.");
  const result: ReviewResult = { of: "media", name, startSec: 0, endSec: Number(probe.durationSec.toFixed(2)), sheets: 0, frames: [], hasWave: false, sound: null };
  let sheets: string[] = [];
  let changes: number[] = [];
  if (probe.hasVideo && kind === "video") {
    const timeline = mediaTimeline({ ...unknown, durationInFrames: Math.max(1, Math.floor(probe.durationSec * FPS)), width: probe.width, height: probe.height }, probe);
    const frames = mediaFrames(timelineDurationInFrames(timeline), request.frames);
    sheets = await renderInTurn(userId, jobId, () => drawSheets(timeline, { media: url }, frames, dir));
    const log = await ffmpegLog(["-i", url, "-an", "-vf", "scale=320:-2,select='gt(scene,0.3)',showinfo", "-f", "null", "-"]);
    const still = await ffmpegLog(["-i", url, "-an", "-vf", "scale=320:-2,freezedetect=n=0.003:d=0.5,blackdetect=d=0.1", "-f", "null", "-"]);
    changes = readShotChanges(log);
    Object.assign(result, {
      frames: frames.map(({ frame, label }) => ({ atSec: Number((frame / FPS).toFixed(2)), label })),
      shotChangesSec: changes,
      black: readStretches(still, "black", probe.durationSec),
      frozen: readStretches(still, "freeze", probe.durationSec),
    });
  }
  const wave = path.join(dir, "wave.png");
  if (probe.hasAudio) {
    result.sound = await measureSound(url, probe.durationSec, 0, changes, wave);
    result.beats = result.sound.lufs === null ? null : await beatsOf(url);
  }
  await savePictures(jobId, sheets, result.sound ? wave : null);
  return { ...result, sheets: sheets.length, hasWave: Boolean(result.sound) };
};

/** Drops the files and rows of this person's older reviews. */
const clearOldReviews = async (userId: string) => {
  const old = await db.videoJob.findMany({
    where: { userId, status: { in: ["succeeded", "failed", "canceled"] }, input: { path: ["mode"], equals: EDIT_REVIEW_MODE } },
    orderBy: { createdAt: "desc" },
    skip: KEEP,
    take: 20,
    select: { id: true },
  });
  for (const { id } of old) {
    await deleteStoredVideoFiles(id);
    await db.videoJob.deleteMany({ where: { id, userId } });
  }
};

/** The worker's side: looks, listens, and keeps what it found beside the job. */
export const runEditReview = async (userId: string, jobId: string) => {
  const job = await db.videoJob.findFirst({ where: { id: jobId, userId }, select: { input: true } });
  const request = readReviewRequest(job?.input);
  if (!request) throw new Error("This review is missing what to look at.");
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-review-"));
  try {
    const result = request.of === "edit" ? await renderInTurn(userId, jobId, () => reviewEdit(userId, jobId, request, dir)) : await reviewMedia(userId, jobId, request, dir);
    if (!(await isStillRunning(userId, jobId))) return;
    await saveReviewResult(jobId, result);
    await transitionVideoJob(jobId, "succeeded", { error: null });
  } catch (error) {
    await clearReviewFiles(jobId);
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  await clearOldReviews(userId).catch((error) => console.error("Could not clear old reviews", error));
};
