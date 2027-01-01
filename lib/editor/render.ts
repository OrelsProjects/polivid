import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { bundle } from "@remotion/bundler";
import { makeCancelSignal, renderMedia, selectComposition } from "@remotion/renderer";
import { libraryFile } from "@/lib/video/backdrops";
import { saveFootage } from "@/lib/video/footage";
import { markVideoJobProgress } from "@/lib/video/jobs";
import { assetUrlMap } from "./asset-url";
import { publicAppUrl, signAssetToken } from "./asset-token";
import { chromeForRender } from "./chrome-executable";
import { directAssetUrl } from "./render-assets";
import { isFrameExtractionFailure } from "./render-failure";
import { dimensionsFor, FPS } from "@/lib/video/schema";
import { levelLoudness } from "./loudness";
import { overlayFilter, type OverlayPlan } from "./overlay";
import type { Timeline } from "./schema";

const execFileAsync = promisify(execFile);

/** Maps a render fraction onto a band of the job's progress bar. */
export const renderProgress = (from: number, to: number, done: number) =>
  Math.round(from + (to - from) * Math.min(1, Math.max(0, done)));

/**
 * Moves the job's progress bar as frames are drawn, and stops the render once the job isn't running
 * any more, so a cancelled export doesn't hold up the next one.
 */
const followRender = (jobId: string, from: number, to: number) => {
  const { cancelSignal, cancel } = makeCancelSignal();
  return {
    cancelSignal,
    onProgress: ({ progress }: { progress: number }) => {
      void markVideoJobProgress(jobId, "render", renderProgress(from, to, progress)).then(
        (running) => {
          if (!running) cancel();
        },
        (error: unknown) => console.error("Could not update the render's progress", error),
      );
    },
  };
};

let bundleLocation: Promise<string> | null = null;

/** The built Remotion project, made once per process. */
export const remotionBundle = () => {
  if (!bundleLocation) {
    bundleLocation = bundle({
      entryPoint: path.join(process.cwd(), "remotion/index.ts"),
      webpackOverride: (config) => ({
        ...config,
        resolve: {
          ...config.resolve,
          alias: {
            ...(config.resolve?.alias as Record<string, string> | undefined),
            "@": process.cwd(),
          },
        },
      }),
    }).catch((error: unknown) => {
      bundleLocation = null;
      throw error;
    });
  }
  return bundleLocation;
};

/** Builds the Remotion bundle ahead of time, so the first export after a restart doesn't wait for it. */
export const warmRemotionBundle = () =>
  remotionBundle().then(
    () => console.info("Remotion bundle ready"),
    (error: unknown) => console.error("Could not build the Remotion bundle ahead of time", error),
  );

/**
 * A frame that couldn't be read out of a clip usually can on a second pass, so that failure gets
 * one more try. Every other failure is thrown as it is.
 */
const withFrameRetry = async <T>(work: () => Promise<T>) => {
  try {
    return await work();
  } catch (error) {
    if (!isFrameExtractionFailure(error)) throw error;
    console.error("The renderer couldn't read a frame from a clip. Rendering once more.", error);
    return work();
  }
};

/** Where the renderer reads each of the timeline's files. */
export const assetUrlsFor = async (userId: string, timeline: Timeline) => {
  const origin = publicAppUrl();
  // Clips are read straight from S3 where possible; the website's asset route is the fallback.
  const direct = new Map(
    await Promise.all(
      timeline.assets.map(async (asset) => [asset.id, await directAssetUrl(userId, asset.source).catch(() => null)] as const),
    ),
  );
  return assetUrlMap(timeline, (asset) => {
    // Built-in clips are public files. Everything else is the person's own and needs a signed link.
    if (asset.source.type === "library") {
      const file = libraryFile(asset.source.id);
      return file ? `${origin}${file}` : null;
    }
    const url = direct.get(asset.id);
    if (url) return url;
    const token = signAssetToken(userId, asset.source);
    return `${origin}/api/editor/assets/${encodeURIComponent(token)}`;
  });
};

/**
 * Renders a timeline that is one video with things drawn over it (see `overlayPlan`): only the
 * drawn layer goes through the browser, on a transparent background, and ffmpeg lays it over the
 * video and keeps the video's own sound. Much faster than drawing every frame of the video.
 */
export const renderOverVideo = async (
  userId: string,
  jobId: string,
  plan: OverlayPlan,
  video: Uint8Array,
  progress: { from: number; to: number },
) => {
  const serveUrl = await remotionBundle();
  const { overlay } = plan;
  const inputProps = { timeline: overlay, assetUrls: await assetUrlsFor(userId, overlay), transparent: true };
  const browserExecutable = await chromeForRender();
  const composition = await selectComposition({ serveUrl, id: "Timeline", inputProps, browserExecutable });
  const { width, height } = dimensionsFor(overlay.format);
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-overlay-"));
  // Drawing the layer is most of the work; laying it over the video is the rest.
  const drawnBy = progress.from + (progress.to - progress.from) * 0.8;
  try {
    const layer = path.join(dir, "layer.mov");
    await withFrameRetry(() =>
      renderMedia({
        composition,
        serveUrl,
        codec: "prores",
        proResProfile: "4444",
        imageFormat: "png",
        pixelFormat: "yuva444p10le",
        outputLocation: layer,
        inputProps,
        browserExecutable,
        ...followRender(jobId, progress.from, drawnBy),
      }),
    );
    await markVideoJobProgress(jobId, "render", Math.round(drawnBy));
    const source = path.join(dir, "video.mp4");
    const output = path.join(dir, `${jobId}.mp4`);
    await writeFile(source, video);
    await execFileAsync(
      "ffmpeg",
      [
        "-loglevel", "error", "-y",
        "-i", source,
        "-i", layer,
        "-filter_complex", overlayFilter({ width, height, fps: FPS, focus: plan.focus }),
        "-map", "[v]",
        "-map", "0:a?",
        "-t", (plan.durationInFrames / FPS).toFixed(3),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        output,
      ],
      { timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 },
    );
    await markVideoJobProgress(jobId, "finalize", 92);
    const leveled = overlay.finish?.loudness ? await levelLoudness(output, overlay.finish.loudness) : output;
    await saveFootage(jobId, new Uint8Array(await readFile(leveled)));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/**
 * Renders a timeline to the job's video file.
 * `progress` is the band of the job's progress bar the render fills. An export owns the whole bar.
 */
export const renderEditProject = async (
  userId: string,
  jobId: string,
  timeline: Timeline,
  progress: { from: number; to: number } = { from: 10, to: 85 },
) => {
  const serveUrl = await remotionBundle();
  const inputProps = { timeline, assetUrls: await assetUrlsFor(userId, timeline) };
  const browserExecutable = await chromeForRender();
  const composition = await selectComposition({
    serveUrl,
    id: "Timeline",
    inputProps,
    browserExecutable,
  });
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-export-"));
  const outputLocation = path.join(dir, `${jobId}.mp4`);
  try {
    await withFrameRetry(() =>
      renderMedia({
        composition,
        serveUrl,
        codec: "h264",
        outputLocation,
        inputProps,
        browserExecutable,
        ...followRender(jobId, progress.from, progress.to),
      }),
    );
    // Past the frames: the file is saved next, which the progress page shows as its own step.
    await markVideoJobProgress(jobId, "finalize", 92);
    const leveled = timeline.finish?.loudness ? await levelLoudness(outputLocation, timeline.finish.loudness) : outputLocation;
    await saveFootage(jobId, new Uint8Array(await readFile(leveled)));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};
