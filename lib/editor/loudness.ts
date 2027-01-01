import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readLoudness } from "./review";

const execFileAsync = promisify(execFile);
const OPTIONS = { timeout: 5 * 60_000, maxBuffer: 64 * 1024 * 1024 };

/** Peaks stay this far under full scale, so that making the file smaller doesn't push them over. */
const CEILING_DB = -1.5;
/** Raising a near-silent mix further than this would mostly raise its noise. */
const MOST_GAIN_DB = 20;

const measure = async (file: string) =>
  readLoudness((await execFileAsync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"], OPTIONS)).stderr);

/**
 * Brings a finished video to this loudness with one change of volume for the whole of it, and a limiter
 * that only touches peaks that would go over. Louder and quieter parts keep their distance. Returns the
 * new file, or the same one when nothing needed changing.
 */
export const levelLoudness = async (file: string, target: number): Promise<string> => {
  const now = await measure(file).catch(() => null);
  if (!now || now.lufs === null) return file;
  const gain = Math.min(MOST_GAIN_DB, target - now.lufs);
  if (Math.abs(gain) < 0.3) return file;
  const output = file.replace(/\.mp4$/, ".leveled.mp4");
  const limit = (10 ** (CEILING_DB / 20)).toFixed(4);
  const over = now.truePeakDb !== null && now.truePeakDb + gain > CEILING_DB;
  const filter = `volume=${gain.toFixed(2)}dB${over ? `,alimiter=limit=${limit}:attack=5:release=80:level=false` : ""}`;
  await execFileAsync("ffmpeg", ["-loglevel", "error", "-y", "-i", file, "-c:v", "copy", "-af", filter, "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", output], OPTIONS);
  return output;
};
