import "server-only";
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { faceCrop, type BasePiece, type TwinFormat } from "./base-plan";
import { TWIN_CROSSFADE_SECONDS, type TwinFaceBox } from "./types";

const execFileAsync = promisify(execFile);

/** sync.so bills per frame at 25 frames a second, so the base is made at 25. */
export const TWIN_FPS = 25;
/** Reversed stretches are rendered in chunks this long, so ffmpeg never holds a whole stretch in memory. */
const REVERSE_CHUNK = 2;

export interface BaseSource {
  file: string;
  width: number;
  height: number;
  face: TwinFaceBox | null;
}

const ffmpeg = (args: string[]) => execFileAsync("ffmpeg", ["-y", "-v", "error", ...args], { maxBuffer: 16 * 1024 * 1024 });

const ENCODE = ["-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(TWIN_FPS)];

/** Crop to the format around the face, scale to the output size, and set the frame rate. Sound is dropped. */
const frameFilter = (source: BaseSource, format: TwinFormat, size: { width: number; height: number }) => {
  const crop = faceCrop(source.width, source.height, format, source.face);
  return `crop=${crop.width}:${crop.height}:${crop.x}:${crop.y},scale=${size.width}:${size.height}:flags=lanczos,setsar=1,fps=${TWIN_FPS}`;
};

const renderForward = async (source: BaseSource, from: number, to: number, filter: string, out: string) => {
  await ffmpeg(["-ss", from.toFixed(3), "-to", to.toFixed(3), "-i", source.file, "-vf", filter, ...ENCODE, out]);
};

const concatCopy = async (files: readonly string[], out: string, dir: string) => {
  if (files.length === 1) {
    await ffmpeg(["-i", files[0], "-c", "copy", out]);
    return;
  }
  const list = path.join(dir, `${path.basename(out)}.txt`);
  await writeFile(list, files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join("\n"));
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out]);
};

/** A stretch played backward: the last chunk first, each chunk reversed. */
const renderReverse = async (source: BaseSource, from: number, to: number, filter: string, out: string, dir: string) => {
  const chunks: string[] = [];
  for (let end = to; end > from + 0.01; end -= REVERSE_CHUNK) {
    const start = Math.max(from, end - REVERSE_CHUNK);
    const chunk = path.join(dir, `${path.basename(out, ".mp4")}-r${chunks.length}.mp4`);
    await ffmpeg(["-ss", start.toFixed(3), "-to", end.toFixed(3), "-i", source.file, "-vf", `${filter},reverse`, ...ENCODE, chunk]);
    chunks.push(chunk);
  }
  await concatCopy(chunks, out, dir);
};

/**
 * Renders the planned stretches into one silent video in the output's shape. Stretches that turn
 * around are butted together, since they continue from the same frame; stretches from different
 * moments are crossfaded.
 */
export const renderBaseFootage = async (input: {
  pieces: readonly BasePiece[];
  sources: ReadonlyMap<string, BaseSource>;
  format: TwinFormat;
  size: { width: number; height: number };
  dir: string;
  out: string;
}) => {
  const rendered: string[] = [];
  for (const [index, piece] of input.pieces.entries()) {
    const source = input.sources.get(piece.clipId);
    if (!source) throw new Error("A clip in the plan is missing.");
    const filter = frameFilter(source, input.format, input.size);
    const out = path.join(input.dir, `piece-${index}.mp4`);
    if (piece.reverse) await renderReverse(source, piece.from, piece.to, filter, out, input.dir);
    else await renderForward(source, piece.from, piece.to, filter, out);
    rendered.push(out);
  }

  // Runs of pieces with no crossfade between them become one file each.
  const groups: string[][] = [];
  input.pieces.forEach((piece, index) => {
    if (index === 0 || piece.join === "crossfade") groups.push([]);
    groups[groups.length - 1].push(rendered[index]);
  });
  const groupFiles: string[] = [];
  for (const [index, files] of groups.entries()) {
    const out = path.join(input.dir, `group-${index}.mp4`);
    await concatCopy(files, out, input.dir);
    groupFiles.push(out);
  }
  if (groupFiles.length === 1) {
    await ffmpeg(["-i", groupFiles[0], "-c", "copy", "-movflags", "+faststart", input.out]);
    return;
  }

  const durations = await Promise.all(groupFiles.map(async (file) => (await probeFile(file)).durationSec));
  const filters: string[] = [];
  let label = "[0:v]";
  let elapsed = durations[0];
  for (let index = 1; index < groupFiles.length; index += 1) {
    const offset = Math.max(0, elapsed - TWIN_CROSSFADE_SECONDS);
    const next = index === groupFiles.length - 1 ? "[v]" : `[x${index}]`;
    filters.push(`${label}[${index}:v]xfade=transition=fade:duration=${TWIN_CROSSFADE_SECONDS}:offset=${offset.toFixed(3)}${next}`);
    label = next;
    elapsed = offset + durations[index];
  }
  await ffmpeg([
    ...groupFiles.flatMap((file) => ["-i", file]),
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[v]",
    ...ENCODE,
    "-movflags",
    "+faststart",
    input.out,
  ]);
};
