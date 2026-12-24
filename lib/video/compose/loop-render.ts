import "server-only";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { openBrowser, renderFrames, selectComposition } from "@remotion/renderer";
import { publicAppUrl } from "@/lib/editor/asset-token";
import { chromeForRender } from "@/lib/editor/chrome-executable";
import { remotionBundle, renderProgress } from "@/lib/editor/render";
import { RenderFailed } from "@/lib/editor/render-failure";
import type { AssetSource, Timeline } from "@/lib/editor/schema";
import { getUpload } from "@/lib/storage/s3";
import { libraryFile } from "../backdrops";
import { FootageStopped, saveFootage, voiceMediaKey } from "../footage";
import { markVideoJobProgress } from "../jobs";
import { readVideoMedia } from "../media-store";
import { dimensionsFor, FPS } from "../schema";
import {
  captionFileName,
  captionFrames,
  captionScript,
  ffmpegProgressSeconds,
  loopFfmpegArgs,
  loopRenderPlan,
  type LoopRenderPlan,
} from "./loop-plan";

const execFileAsync = promisify(execFile);

/** Longer than any loop video should take, so a stuck ffmpeg can't hold the render slot forever. */
const FFMPEG_TIMEOUT_MS = 20 * 60_000;
/** Drawing the caption pictures is the small part of the work; laying everything together is the rest. */
const CAPTIONS_SHARE = 0.2;

/**
 * Draws one picture per caption on a see-through background, in one browser, and writes them
 * next to a blank picture for the moments nothing is on screen.
 */
const drawCaptions = async (plan: LoopRenderPlan, dir: string, onDone: (fraction: number) => void) => {
  const frames = captionFrames(plan.cues);
  const { width, height } = dimensionsFor(plan.layer.format);
  if (plan.cues.some((cue) => cue.frame === null)) {
    await execFileAsync(
      "ffmpeg",
      ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=black@0.0:s=${width}x${height},format=rgba`, "-frames:v", "1", path.join(dir, captionFileName(null))],
      { timeout: 60_000 },
    );
  }
  if (frames.length > 0) {
    const serveUrl = await remotionBundle();
    const inputProps = { timeline: plan.layer, assetUrls: {}, transparent: true };
    const browser = await openBrowser("chrome", { browserExecutable: await chromeForRender() });
    try {
      const composition = await selectComposition({ serveUrl, id: "Timeline", inputProps, puppeteerInstance: browser });
      await renderFrames({
        composition,
        serveUrl,
        inputProps,
        puppeteerInstance: browser,
        imageFormat: "png",
        outputDir: null,
        frames,
        concurrency: 1,
        onStart: () => undefined,
        onFrameUpdate: (rendered) => onDone(rendered / frames.length),
        onFrameBuffer: (buffer, frame) => writeFile(path.join(dir, captionFileName(frame)), buffer),
      });
    } finally {
      await browser.close({ silent: true }).catch(() => undefined);
    }
  }
  const list = path.join(dir, "captions.ffconcat");
  await writeFile(list, captionScript(plan.cues, plan.durationInFrames, FPS));
  return list;
};

/** Runs ffmpeg, reporting seconds written. `onSeconds` returns false to stop it (the video was canceled). */
const runFfmpeg = (args: string[], onSeconds: (seconds: number) => Promise<boolean>) =>
  new Promise<"done" | "stopped">((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let errors = "";
    let stopped = false;
    let reporting = false;
    const timer = setTimeout(() => child.kill("SIGKILL"), FFMPEG_TIMEOUT_MS);
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      const seconds = ffmpegProgressSeconds(chunk);
      if (seconds === null || reporting || stopped) return;
      reporting = true;
      void onSeconds(seconds)
        .then((go) => {
          if (go) return;
          stopped = true;
          child.kill("SIGKILL");
        })
        .catch(() => undefined)
        .finally(() => {
          reporting = false;
        });
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      errors = (errors + chunk).slice(-4000);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (stopped) return resolve("stopped");
      if (code === 0) return resolve("done");
      console.error("ffmpeg could not put the loop video together", { code, errors });
      reject(new RenderFailed());
    });
  });

/**
 * Puts a loop video together from files: the clip, the voice, and the plan's captions.
 * Everything it writes on the way stays in `dir`. Resolves "stopped" when `onProgress` says to stop.
 */
export const renderLoopFiles = async (input: {
  plan: LoopRenderPlan;
  background: string;
  voice: string;
  output: string;
  dir: string;
  /** 0 to 1. Return false to stop. */
  onProgress: (fraction: number) => Promise<boolean>;
}) => {
  const { plan } = input;
  const { width, height } = dimensionsFor(plan.layer.format);
  const captions =
    plan.cues.length > 0
      ? await drawCaptions(plan, input.dir, (fraction) => void input.onProgress(fraction * CAPTIONS_SHARE))
      : null;
  const drawn = captions ? CAPTIONS_SHARE : 0;
  const seconds = plan.durationInFrames / FPS;
  const args = loopFfmpegArgs({
    background: input.background,
    voice: input.voice,
    captions,
    output: input.output,
    width,
    height,
    fps: FPS,
    durationInFrames: plan.durationInFrames,
  });
  return runFfmpeg(args, (written) => input.onProgress(drawn + (1 - drawn) * Math.min(1, written / seconds)));
};

/** HDR clips need their colors mapped down, which the full render does and plain ffmpeg here does not. */
const isHdr = async (file: string) => {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "default=nw=1:nk=1", file],
      { timeout: 30_000 },
    );
    return /smpte2084|arib-std-b67/.test(stdout);
  } catch {
    return false;
  }
};

/** The clip on disk: a built-in loop straight from the app's own files, or the person's upload. */
const backgroundFile = async (source: AssetSource, dir: string) => {
  if (source.type === "library") {
    const file = libraryFile(source.id);
    if (!file) return null;
    const local = path.join(process.cwd(), "public", file);
    if (existsSync(local)) return local;
    const response = await fetch(`${publicAppUrl()}${file}`);
    if (!response.ok) return null;
    const copy = path.join(dir, path.basename(file));
    await writeFile(copy, new Uint8Array(await response.arrayBuffer()));
    return copy;
  }
  if (source.type === "upload") {
    const copy = path.join(dir, `background${path.extname(source.key) || ".mp4"}`);
    await writeFile(copy, (await getUpload(source.key)).bytes);
    return (await isHdr(copy)) ? null : copy;
  }
  return null;
};

/**
 * Renders a narrated loop video the light way and saves it as the job's file. No browser draws
 * the video: ffmpeg repeats the clip under the voice, and the browser only draws each caption once.
 *
 * Returns false, with nothing saved, when this timeline or its clip needs the full render instead:
 * something on it moves, the clip is HDR, or ffmpeg couldn't read the clip.
 */
export const renderLoopVideo = async (
  jobId: string,
  timeline: Timeline,
  progress: { from: number; to: number },
) => {
  const plan = loopRenderPlan(timeline);
  if (!plan) return false;
  const background = timeline.assets.find((asset) => asset.id === plan.backgroundAssetId)?.source;
  const voiceSource = timeline.assets.find((asset) => asset.id === plan.voiceAssetId)?.source;
  if (!background || voiceSource?.type !== "voice") return false;

  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-loop-render-"));
  try {
    const clip = await backgroundFile(background, dir);
    if (!clip) return false;
    const voiceBytes = await readVideoMedia(voiceMediaKey(voiceSource.videoId));
    if (!voiceBytes) throw new Error("The voice didn't come back. Try again.");
    const voice = path.join(dir, "voice.mp3");
    await writeFile(voice, voiceBytes);
    const output = path.join(dir, `${jobId}.mp4`);

    let shown = -1;
    const outcome = await renderLoopFiles({
      plan,
      background: clip,
      voice,
      output,
      dir,
      onProgress: async (fraction) => {
        const pct = renderProgress(progress.from, progress.to, fraction);
        if (pct === shown) return true;
        shown = pct;
        return markVideoJobProgress(jobId, "render", pct);
      },
    }).catch((error: unknown) => {
      // ffmpeg couldn't take this clip (the reason is in the log). The full render gets a try.
      if (error instanceof RenderFailed) return "failed" as const;
      throw error;
    });
    if (outcome === "stopped") throw new FootageStopped();
    if (outcome === "failed") return false;
    await markVideoJobProgress(jobId, "finalize", Math.max(92, progress.to));
    await saveFootage(jobId, new Uint8Array(await readFile(output)));
    return true;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};
