import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { SongWord } from "@/lib/music/song-plan";
import { extractFrameAt, extractLastFrame } from "@/lib/production/review/frames";
import { probeFile, type MediaProbe } from "@/lib/production/review/ffmpeg";
import { captionLines, captionPng } from "./lyric-captions";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 300_000;

/** Joins clips in order. Size and fps follow the first clip. Silent clips get silent audio. `showFor` trims a shot that was filmed longer than it stays on screen. */
export const stitchClips = async (clips: Uint8Array[], showFor?: readonly number[]) => {
  if (clips.length === 0) throw new Error("Nothing to stitch.");
  if (clips.length === 1 && !showFor?.[0]) return clips[0]!;

  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-stitch-"));
  try {
    const files = await Promise.all(
      clips.map(async (bytes, index) => {
        const file = path.join(dir, `clip-${index}.mp4`);
        await writeFile(file, bytes);
        return file;
      }),
    );
    const probes = await Promise.all(files.map((file) => probeFile(file)));
    const output = path.join(dir, "stitched.mp4");
    await execFileAsync("ffmpeg", stitchArgs(files, probes, output, showFor), { timeout: TIMEOUT_MS });
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/**
 * Trims each silent clip to its slot, joins them, and lays one song underneath.
 * Lyric lines are burned from the song's word times when on-screen words are on.
 */
export const assembleSongVideo = async (input: {
  clips: Uint8Array[];
  durations: number[];
  song: Uint8Array;
  words: readonly SongWord[];
  showText: boolean;
  songStartSec?: number;
}) => {
  if (input.clips.length === 0) throw new Error("Nothing to stitch.");
  if (input.clips.length !== input.durations.length) throw new Error("Each clip needs a duration.");

  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-song-"));
  try {
    const files = await Promise.all(
      input.clips.map(async (bytes, index) => {
        const file = path.join(dir, `clip-${index}.mp4`);
        await writeFile(file, bytes);
        return file;
      }),
    );
    const songFile = path.join(dir, "song.mp3");
    await writeFile(songFile, input.song);
    const probes = await Promise.all(files.map((file) => probeFile(file)));
    const first = probes[0];
    if (!first?.hasVideo) throw new Error("The first clip has no video.");
    const width = first.width ?? 1280;
    const height = first.height ?? 720;
    const fps = first.fps && first.fps > 0 ? first.fps : 24;
    const fpsLabel = Number.isInteger(fps) ? String(fps) : fps.toFixed(3);
    const total = input.durations.reduce((sum, part) => sum + part, 0);
    const start = Math.max(0, input.songStartSec ?? 0);
    const lines = input.showText ? captionLines(input.words, start + total).filter((line) => line.endSec > start) : [];
    const captionFiles = await Promise.all(
      lines.map(async (line, index) => {
        const file = path.join(dir, `caption-${index}.png`);
        await writeFile(file, captionPng(line.text));
        return file;
      }),
    );

    const output = path.join(dir, "song-video.mp4");
    const args = ["-y"];
    for (const file of files) args.push("-i", file);
    args.push("-i", songFile);
    for (const file of captionFiles) args.push("-i", file);

    const filters: string[] = [];
    const videoLabels: string[] = [];
    files.forEach((_, index) => {
      const duration = Math.max(0.1, input.durations[index] ?? 0.1);
      filters.push(
        `[${index}:v]trim=duration=${duration.toFixed(3)},setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${fpsLabel},setsar=1,format=yuv420p[v${index}]`,
      );
      videoLabels.push(`[v${index}]`);
    });
    filters.push(`${videoLabels.join("")}concat=n=${files.length}:v=1:a=0[picture]`);
    let picture = "picture";
    const captionInput = files.length + 1;
    lines.forEach((line, index) => {
      const from = Math.max(0, line.startSec - start).toFixed(3);
      const to = Math.max(Number(from) + 0.2, line.endSec - start).toFixed(3);
      const next = `cap${index}`;
      filters.push(
        `[${picture}][${captionInput + index}:v]overlay=x=(W-w)/2:y=H-h-80:enable='between(t\\,${from}\\,${to})'[${next}]`,
      );
      picture = next;
    });
    filters.push(
      `[${files.length}:a]atrim=start=${start.toFixed(3)}:duration=${total.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[music]`,
    );
    args.push(
      "-filter_complex",
      filters.join(";"),
      "-map",
      `[${picture}]`,
      "-map",
      "[music]",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-shortest",
      "-movflags",
      "+faststart",
      output,
    );
    await execFileAsync("ffmpeg", args, { timeout: TIMEOUT_MS });
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

export const sliceSong = async (song: Uint8Array, startSec: number, durationSec: number) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-slice-"));
  try {
    const source = path.join(dir, "song.mp3");
    const output = path.join(dir, "slice.wav");
    await writeFile(source, song);
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        Math.max(0, startSec).toFixed(3),
        "-t",
        Math.max(0.1, durationSec).toFixed(3),
        "-i",
        source,
        "-vn",
        "-acodec",
        "pcm_s16le",
        "-ar",
        "44100",
        "-ac",
        "2",
        output,
      ],
      { timeout: 60_000 },
    );
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** The clip's last frame as a data URL, or the frame it's cut on when it's shown for only `shownSec`. */
export const lastFrameDataUrl = async (video: Uint8Array, shownSec?: number) => {
  const frame = shownSec && shownSec > 0 ? await extractFrameAt(video, shownSec) : await extractLastFrame(video);
  return `data:${frame.mime};base64,${Buffer.from(frame.bytes).toString("base64")}`;
};

const stitchArgs = (files: string[], probes: MediaProbe[], output: string, showFor?: readonly number[]) => {
  const first = probes[0];
  if (!first?.hasVideo) throw new Error("The first clip has no video.");
  const width = first.width ?? 1280;
  const height = first.height ?? 720;
  const fps = first.fps && first.fps > 0 ? first.fps : 24;
  const fpsLabel = Number.isInteger(fps) ? String(fps) : fps.toFixed(3);
  const playable = probes.map((probe, index) => {
    const shown = showFor?.[index];
    if (!shown || shown <= 0) return Math.max(probe.durationSec, 0.1);
    return Math.max(0.1, Math.min(probe.durationSec, shown));
  });

  const args: string[] = ["-y"];
  for (const file of files) args.push("-i", file);

  const silentIndexes: number[] = [];
  for (const [index, probe] of probes.entries()) {
    if (probe.hasAudio) continue;
    args.push("-f", "lavfi", "-t", String(playable[index] ?? 0.1), "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
    silentIndexes.push(index);
  }

  const filters: string[] = [];
  const concatParts: string[] = [];
  for (const [index, probe] of probes.entries()) {
    const shown = showFor?.[index];
    const trimTo = shown && shown > 0 && shown < probe.durationSec - 0.04 ? shown : null;
    const videoTrim = trimTo ? `trim=duration=${trimTo.toFixed(3)},setpts=PTS-STARTPTS,` : "";
    const audioTrim = trimTo ? `atrim=duration=${trimTo.toFixed(3)},asetpts=PTS-STARTPTS,` : "";
    filters.push(
      `[${index}:v]${videoTrim}scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${fpsLabel},setsar=1,format=yuv420p[v${index}]`,
    );
    const audioInput = probe.hasAudio ? index : files.length + silentIndexes.indexOf(index);
    filters.push(
      `[${audioInput}:a]${audioTrim}aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,aresample=48000[a${index}]`,
    );
    concatParts.push(`[v${index}][a${index}]`);
  }

  args.push(
    "-filter_complex",
    `${filters.join(";")};${concatParts.join("")}concat=n=${files.length}:v=1:a=1[v][a]`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    output,
  );
  return args;
};

/** The silent stretches in a clip's sound, as [start, end] seconds. A stretch still running at the end has end null. */
const silences = async (clip: Uint8Array, noiseDb: number, minSec: number) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-silence-"));
  try {
    const input = path.join(dir, "clip.mp4");
    await writeFile(input, clip);
    const probe = await probeFile(input).catch(() => null);
    if (!probe?.hasAudio) return null;
    const { stderr } = await execFileAsync(
      "ffmpeg",
      ["-i", input, "-vn", "-af", `silencedetect=n=${noiseDb}dB:d=${minSec}`, "-f", "null", "-"],
      { timeout: 60_000 },
    );
    return speechGaps(stderr);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** Reads ffmpeg silencedetect output into [start, end] pairs. A stretch still running at the end has end null. */
export const speechGaps = (log: string) => {
  const gaps: [number, number | null][] = [];
  for (const match of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    const at = Math.max(0, Number(match[2]));
    if (match[1] === "start") gaps.push([at, null]);
    else if (gaps.length > 0 && gaps[gaps.length - 1]![1] === null) gaps[gaps.length - 1]![1] = at;
  }
  return gaps;
};

/** Where speech starts: after the silence the clip opens on, if it opens on one. */
export const speechStartsAt = (gaps: readonly [number, number | null][]) => {
  const opening = gaps[0];
  return opening && opening[0] <= 0.05 ? (opening[1] ?? null) : 0;
};

/**
 * Where the clip's spoken line ends: the first pause still going at `notBefore`, or starting after it, so a
 * line that runs past its planned end is kept whole and one already done ends where it did. `notBefore`
 * counts from where speech starts, so the quiet while the action opens is never taken for the line's end.
 * Null when there's no pause before the clip ends, or no speech at all.
 */
export const lineEndsAt = (gaps: readonly [number, number | null][], notBefore: number) => {
  const starts = speechStartsAt(gaps);
  if (starts === null) return null;
  const after = starts + notBefore;
  return gaps.find(([start, end]) => start >= starts && (start >= after || end === null || end > after))?.[0] ?? null;
};

/**
 * How long to show a shot whose model said the line itself: at least `planned`, and long enough to
 * finish the line plus a short breath, never longer than the clip. `spokenEnd` is when the last word
 * ends, from a transcript; without one the line's end is found from the pauses in the sound. Falls back
 * to `planned` when the sound can't be read.
 */
export const shownToFinishLine = async (clip: Uint8Array, planned: number, filmed: number, spokenEnd?: number | null) => {
  const keep = (kept: number) => Math.min(filmed, Math.max(planned, Math.round(kept * 100) / 100));
  if (typeof spokenEnd === "number" && Number.isFinite(spokenEnd) && spokenEnd > 0) return keep(spokenEnd + 0.3);
  const gaps = await silences(clip, -35, 0.35).catch(() => null);
  if (!gaps) return planned;
  const end = lineEndsAt(gaps, Math.max(0, planned - 0.4));
  return keep(end === null ? filmed : end + 0.25);
};

/** A clip's sound as a small mono MP3, for speech-to-text. Null when the clip has no sound. */
export const clipSpeechMp3 = async (clip: Uint8Array) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-speech-"));
  try {
    const input = path.join(dir, "clip.mp4");
    const output = path.join(dir, "speech.mp3");
    await writeFile(input, clip);
    const probe = await probeFile(input).catch(() => null);
    if (!probe?.hasAudio) return null;
    await execFileAsync("ffmpeg", ["-loglevel", "error", "-y", "-i", input, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", output], {
      timeout: 60_000,
    });
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/**
 * The same clip with its sound turned all the way down. The audio track stays, silent, so clips
 * join the same way whether or not they keep their sound.
 */
export const muteClip = async (clip: Uint8Array) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-mute-"));
  try {
    const input = path.join(dir, "clip.mp4");
    const output = path.join(dir, "muted.mp4");
    await writeFile(input, clip);
    const probe = await probeFile(input).catch(() => null);
    if (!probe?.hasAudio) return clip;
    await execFileAsync("ffmpeg", ["-y", "-i", input, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", "volume=0", "-c:a", "aac", output], {
      timeout: TIMEOUT_MS,
    });
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/**
 * The video with its own sound replaced by these sounds, each starting at its time. Everything
 * else is silent. With no sounds the video comes back silent.
 */
export const layAudioAt = async (video: Uint8Array, sounds: readonly { bytes: Uint8Array; atSec: number; gainDb?: number }[]) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-sfx-"));
  try {
    const input = path.join(dir, "video.mp4");
    const output = path.join(dir, "with-sound.mp4");
    await writeFile(input, video);
    const probe = await probeFile(input);
    const duration = Math.max(0.1, probe.durationSec).toFixed(3);
    const files = await Promise.all(
      sounds.map(async (sound, index) => {
        const file = path.join(dir, `sound-${index}.mp3`);
        await writeFile(file, sound.bytes);
        return file;
      }),
    );
    const silence = `anullsrc=channel_layout=stereo:sample_rate=44100:d=${duration}`;
    const delayed = sounds.map((sound, index) => {
      const ms = Math.max(0, Math.round(sound.atSec * 1000));
      return `[${index + 1}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${(sound.gainDb ?? 0).toFixed(1)}dB,adelay=${ms}|${ms}[s${index}]`;
    });
    const mix = `[bed]${sounds.map((_, index) => `[s${index}]`).join("")}amix=inputs=${sounds.length + 1}:duration=first:normalize=0[a]`;
    const filter = [`${silence}[bed]`, ...delayed, mix].join(";");
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", input, ...files.flatMap((file) => ["-i", file]), "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-t", duration, output],
      { timeout: TIMEOUT_MS },
    );
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

/** Social platforms play at about -14 LUFS; a quieter video sounds weak next to its neighbours in the feed. */
export const SOCIAL_LUFS = -14;

/**
 * The video at a set loudness (integrated LUFS, true peak at most -1 dBTP), picture untouched. A video
 * with no sound comes back as it is.
 */
export const normalizeLoudness = async (video: Uint8Array, lufs = SOCIAL_LUFS) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-loud-"));
  try {
    const input = path.join(dir, "video.mp4");
    const output = path.join(dir, "loud.mp4");
    await writeFile(input, video);
    const probe = await probeFile(input).catch(() => null);
    if (!probe?.hasAudio) return video;
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", input, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", `loudnorm=I=${lufs}:TP=-1:LRA=11`, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", output],
      { timeout: TIMEOUT_MS },
    );
    return new Uint8Array(await readFile(output));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};
