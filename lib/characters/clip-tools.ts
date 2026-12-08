"use client";

import { candidateTimes, encodeWav, laplacianVariance, loudShare, pickSharpSpaced, toGray } from "./clip-math";
import { MAX_VOICE_UPLOAD_SECONDS } from "@/lib/voice/constants";

export { MAX_VOICE_UPLOAD_SECONDS } from "@/lib/voice/constants";

const once = (target: EventTarget, event: string, timeoutMs = 15_000) =>
  new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("The clip took too long to load."));
    }, timeoutMs);
    const done = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error("The browser couldn't read that clip."));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(event, done);
      target.removeEventListener("error", fail);
    };
    target.addEventListener(event, done);
    target.addEventListener("error", fail);
  });

const loadVideo = async (url: string) => {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  video.src = url;
  await once(video, "loadeddata");
  return video;
};

const seek = async (video: HTMLVideoElement, time: number) => {
  video.currentTime = Math.min(Math.max(0, time), Math.max(0, video.duration - 0.05));
  await once(video, "seeked");
};

/** Clip length in seconds, read in the browser before upload. */
export const clipDuration = async (file: File) => {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = url;
    await once(video, "loadedmetadata");
    return Number.isFinite(video.duration) ? video.duration : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
};

/**
 * The sharpest frames of a clip as JPEGs, spread out over its length.
 * Runs in the browser so it works on hosts without ffmpeg.
 */
export const extractSharpFrames = async (url: string, count = 4) => {
  const video = await loadVideo(url);
  const duration = video.duration;
  if (!(duration > 0)) throw new Error("That clip has no length.");
  const probe = document.createElement("canvas");
  const probeWidth = 160;
  probe.width = probeWidth;
  probe.height = Math.max(1, Math.round((probeWidth * video.videoHeight) / Math.max(1, video.videoWidth)));
  const probeContext = probe.getContext("2d", { willReadFrequently: true });
  if (!probeContext) throw new Error("This browser can't read video frames.");
  const scored: { time: number; score: number }[] = [];
  for (const time of candidateTimes(duration, Math.max(count * 3, 8))) {
    await seek(video, time);
    probeContext.drawImage(video, 0, 0, probe.width, probe.height);
    const pixels = probeContext.getImageData(0, 0, probe.width, probe.height).data;
    scored.push({ time, score: laplacianVariance(toGray(pixels), probe.width, probe.height) });
  }
  const chosen = pickSharpSpaced(scored, count, duration / (count * 2));
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't read video frames.");
  const frames: { blob: Blob; time: number }[] = [];
  for (const frame of chosen) {
    await seek(video, frame.time);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (blob) frames.push({ blob, time: frame.time });
  }
  video.removeAttribute("src");
  video.load();
  return frames;
};

/**
 * Sound taken out of a video is sent at 24 kHz: it keeps everything up to 12 kHz, the breath and
 * sibilance that make a voice sound like the person, at half the bytes of 48 kHz.
 */
export const VOICE_SAMPLE_RATE = 24_000;
/** Compressed audio files go to the voice service exactly as they were picked, at their own quality. */
const PASS_THROUGH_TYPES = new Set(["audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/webm"]);
const EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "m4a",
  "audio/webm": "webm",
  "audio/wav": "wav",
};
/** The file name a voice sample is sent under, so the server reads its type right. */
export const voiceSampleFileName = (blob: Blob, index: number) =>
  `clip-${index + 1}.${EXTENSIONS[blob.type.split(";")[0]!.trim().toLowerCase()] ?? "wav"}`;
/** A recording shorter than this can't be used, so a nearly full list takes no more. */
export const MIN_VOICE_SAMPLE_SECONDS = 3;
/** Header bytes before the samples in the WAV that extractVoiceWav writes. */
const WAV_HEADER_BYTES = 44;

/**
 * The sound of a clip (by URL) or of a file the person picked (audio or video), as a mono WAV
 * for building a voice. Decoding in the browser means MP3, M4A, WAV, MP4, MOV, and WebM all take the same path.
 * Throws when there is no sound.
 */
/**
 * A recording to build a voice from, within what is left of the seconds and bytes. A compressed
 * audio file that fits is kept exactly as it is. Anything else, or one that doesn't fit, becomes a
 * 24 kHz mono WAV of its sound, trimmed to fit.
 */
export const voiceSampleFrom = async (
  source: string | Blob,
  limits: { maxSeconds: number; maxBytes: number; passThrough?: boolean },
): Promise<{ blob: Blob; seconds: number }> => {
  let data: ArrayBuffer;
  if (typeof source === "string") {
    const response = await fetch(source);
    if (!response.ok) throw new Error("Couldn't download that clip.");
    data = await response.arrayBuffer();
  } else {
    data = await source.arrayBuffer();
  }
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(data);
  } catch {
    throw new Error("That clip has no sound the browser can read.");
  } finally {
    void context.close();
  }
  if (decoded.duration < 3) throw new Error("That recording is too short. Use at least 10 seconds of them talking.");
  if (
    limits.passThrough !== false &&
    source instanceof Blob &&
    PASS_THROUGH_TYPES.has(source.type.split(";")[0]!.trim().toLowerCase()) &&
    decoded.duration <= Math.min(limits.maxSeconds, MAX_VOICE_UPLOAD_SECONDS) &&
    source.size <= limits.maxBytes
  ) {
    if (loudShare(decoded.getChannelData(0)) < 0.05) throw new Error("That recording is almost silent. Use one where they talk.");
    return { blob: source, seconds: decoded.duration };
  }
  const byteSeconds = (limits.maxBytes - WAV_HEADER_BYTES) / (VOICE_SAMPLE_RATE * 2);
  const seconds = Math.min(decoded.duration, limits.maxSeconds, MAX_VOICE_UPLOAD_SECONDS, byteSeconds);
  if (seconds < MIN_VOICE_SAMPLE_SECONDS) throw new Error("There's no room left for this one. Remove a recording first.");
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * VOICE_SAMPLE_RATE), VOICE_SAMPLE_RATE);
  const player = offline.createBufferSource();
  player.buffer = decoded;
  player.connect(offline.destination);
  player.start(0, 0, seconds);
  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  if (loudShare(samples) < 0.05) throw new Error("That recording is almost silent. Use one where they talk.");
  return { blob: new Blob([encodeWav(samples, VOICE_SAMPLE_RATE) as BlobPart], { type: "audio/wav" }), seconds };
};
