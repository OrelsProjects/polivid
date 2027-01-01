import "server-only";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import {
  judgeClip,
  parseMeanVolume,
  parseSceneTimes,
  parseSilences,
  silenceThreshold,
  type ClipMeasurements,
  type FaceFrame,
} from "./quality";

const execFileAsync = promisify(execFile);

/**
 * The OpenCV face models, pinned by hash. YuNet finds faces; SFace turns a face into an embedding
 * for matching. Both run on the machine that checks the clip, so no face leaves it.
 */
const FACE_MODELS = [
  {
    file: "yunet.onnx",
    url: "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    sha256: "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
  },
  {
    file: "sface.onnx",
    url: "https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
    sha256: "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
  },
] as const;

const WORKER_MODELS = "/opt/polivid/models";
const WORKER_PYTHON = "/opt/polivid/py/bin/python";

/** The Python that has OpenCV: TWIN_PYTHON, the worker's venv, or python3. */
export const twinPython = () => process.env.TWIN_PYTHON?.trim() || (existsSync(WORKER_PYTHON) ? WORKER_PYTHON : "python3");

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A folder with both face models, downloaded once and checked against their hashes. */
export const faceModelDir = async () => {
  const configured = process.env.TWIN_MODEL_DIR?.trim();
  const dir = configured || (existsSync(path.join(WORKER_MODELS, "yunet.onnx")) ? WORKER_MODELS : path.join(os.tmpdir(), "polivid-face-models"));
  await mkdir(dir, { recursive: true });
  for (const model of FACE_MODELS) {
    // The models live outside the repo. Without these comments the build can't tell, and packs the whole
    // repo into every server function, past Vercel's 250 MB limit.
    const file = path.join(/*turbopackIgnore: true*/ dir, model.file);
    if (existsSync(/*turbopackIgnore: true*/ file) && sha256(new Uint8Array(await readFile(/*turbopackIgnore: true*/ file))) === model.sha256) continue;
    const response = await fetch(model.url);
    if (!response.ok) throw new Error(`Could not download the face model ${model.file} (${response.status}).`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (sha256(bytes) !== model.sha256) throw new Error(`The face model ${model.file} did not match its pinned hash.`);
    const partial = `${file}.${process.pid}.part`;
    await writeFile(partial, bytes);
    await rename(partial, file);
  }
  return dir;
};

interface ProbeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  color_transfer?: string;
  side_data_list?: { side_data_type?: string; rotation?: number; dv_profile?: number }[];
  tags?: { rotate?: string };
}

const rate = (value?: string) => {
  const [num, den] = (value ?? "0/1").split("/").map(Number);
  return den ? num / den : 0;
};

export interface ClipProbe {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  hdr: string | null;
  hasAudio: boolean;
}

/** Size as shown (after rotation), frame rate, length, and whether the clip is HDR. */
export const probeClip = async (file: string): Promise<ClipProbe> => {
  const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], {
    maxBuffer: 8 * 1024 * 1024,
  });
  const json = JSON.parse(stdout) as { streams?: ProbeStream[]; format?: { duration?: string } };
  const video = json.streams?.find((stream) => stream.codec_type === "video");
  if (!video?.width || !video.height) throw new Error("This file has no video in it.");
  const rotation =
    video.side_data_list?.find((data) => typeof data.rotation === "number")?.rotation ?? Number(video.tags?.rotate ?? 0);
  const turned = Math.abs(rotation) % 180 === 90;
  const transfer = video.color_transfer ?? "";
  const dolby = video.side_data_list?.some((data) => /DOVI|Dolby Vision/i.test(data.side_data_type ?? ""));
  const hdr = transfer === "smpte2084" || transfer === "arib-std-b67" ? transfer : dolby ? "smpte2084" : null;
  return {
    width: turned ? video.height : video.width,
    height: turned ? video.width : video.height,
    fps: rate(video.avg_frame_rate) || rate(video.r_frame_rate),
    durationSec: Number(json.format?.duration ?? 0),
    hdr,
    hasAudio: Boolean(json.streams?.some((stream) => stream.codec_type === "audio")),
  };
};

const ffmpegLog = async (args: string[]) => {
  // ffmpeg writes filter output to stderr and exits 0.
  const { stderr } = await execFileAsync("ffmpeg", ["-hide_banner", "-nostats", ...args], { maxBuffer: 32 * 1024 * 1024 });
  return stderr;
};

/** Moments where the whole picture changes at once: a cut in the take. */
export const findCuts = async (file: string) =>
  parseSceneTimes(
    await ffmpegLog(["-i", file, "-an", "-vf", "scale=320:-2,select='gt(scene,0.4)',showinfo", "-f", "null", "-"]),
  );

/** Silences between sentences, with the threshold set from the clip's own loudness. */
export const findSilences = async (file: string, durationSec: number) => {
  const mean = parseMeanVolume(await ffmpegLog(["-i", file, "-vn", "-af", "volumedetect", "-f", "null", "-"]));
  const log = await ffmpegLog(["-i", file, "-vn", "-af", `silencedetect=noise=${silenceThreshold(mean)}dB:d=0.25`, "-f", "null", "-"]);
  return parseSilences(log, durationSec);
};

export interface FacePass {
  frames: FaceFrame[];
  embedding?: number[];
}

/** Frames sampled five times a second, the short side scaled to 360 pixels, through face.py. */
export const runFacePass = async (file: string, probe: { width: number; height: number }, options: { fps?: number; embed?: number } = {}) => {
  const short = 360;
  const scale = short / Math.min(probe.width, probe.height);
  const width = Math.max(2, Math.round((probe.width * scale) / 2) * 2);
  const height = Math.max(2, Math.round((probe.height * scale) / 2) * 2);
  const script = path.join(process.cwd(), "lib", "twin", "face.py");
  const { stdout } = await execFileAsync(
    twinPython(),
    [
      script,
      "--video",
      file,
      "--models",
      await faceModelDir(),
      "--width",
      String(width),
      "--height",
      String(height),
      "--fps",
      String(options.fps ?? 5),
      "--embed",
      String(options.embed ?? 8),
    ],
    { maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60 * 1000 },
  );
  return JSON.parse(stdout) as FacePass;
};

/** Everything the check needs from one clip on disk. */
export const measureClip = async (file: string): Promise<ClipMeasurements> => {
  const probe = await probeClip(file);
  const [cuts, silences, face] = await Promise.all([
    findCuts(file),
    probe.hasAudio ? findSilences(file, probe.durationSec) : Promise.resolve([]),
    runFacePass(file, probe),
  ]);
  return { ...probe, cuts, silences, frames: face.frames, embedding: face.embedding };
};

/** The Twin Video check for a clip on disk. */
export const checkClipFile = async (file: string) => judgeClip(await measureClip(file));
