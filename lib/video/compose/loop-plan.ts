/**
 * The light way to make a narrated video over a looping background.
 *
 * Such a video is a clip that repeats, a voice, and captions that stand still while they are up.
 * None of that needs a browser to draw every frame: ffmpeg repeats the clip and lays the voice
 * on, and each caption is drawn once, as a picture, and held for as long as it is on screen.
 *
 * Nothing here touches the network or the disk, so it can be tested on its own.
 */
import { isRetouched } from "@/lib/editor/overlay";
import { isWordByWord } from "@/lib/editor/caption-words";
import { timelineDurationInFrames, type TextItem, type Timeline, type TimelineItem, type VideoItem } from "@/lib/editor/schema";

export interface CaptionCue {
  /** First frame of the finished video this picture is on screen. */
  from: number;
  /** The frame of the caption layer to draw for it. Null when nothing is on screen. */
  frame: number | null;
}

export interface LoopRenderPlan {
  /** Frames the finished video runs. */
  durationInFrames: number;
  /** Asset id of the clip that repeats under everything. */
  backgroundAssetId: string;
  /** Asset id of the voice. */
  voiceAssetId: string;
  /** Only the captions, to be drawn on a see-through background. */
  layer: Timeline;
  /** Which caption picture is up from which frame, back to back from frame 0. Empty with no captions. */
  cues: CaptionCue[];
}

const isPlainPass = (item: TimelineItem): item is VideoItem =>
  item.kind === "video" &&
  !item.region &&
  !item.radius &&
  !item.motion &&
  !item.focus &&
  !item.transitionIn &&
  !item.transitionOut &&
  item.opacity === 1 &&
  item.trimStart === 0 &&
  !isRetouched(item) &&
  !item.effects &&
  !item.crop &&
  item.transform.x === 0 &&
  item.transform.y === 0 &&
  item.transform.scale === 1 &&
  item.transform.rotation === 0 &&
  item.transform.fit === "cover";

const still = (animation: TextItem["animationIn"]) => animation.type === "none" || animation.durationInFrames <= 0;

/** Text that looks the same on every frame it is up. */
const standsStill = (item: TimelineItem): item is TextItem =>
  item.kind === "text" &&
  !item.transitionIn &&
  !item.transitionOut &&
  still(item.animationIn) &&
  still(item.animationOut) &&
  !isWordByWord(item);

/**
 * True when the passes run back to back from frame 0 to `total`, and every pass but the last
 * plays the whole clip. Then repeating the file end to end gives the same picture.
 */
const repeatsThroughout = (passes: readonly VideoItem[], total: number, clipFrames: number | null) => {
  let reached = 0;
  for (const [index, pass] of passes.entries()) {
    if (pass.from !== reached) return false;
    const last = index === passes.length - 1;
    if (clipFrames !== null && (last ? pass.durationInFrames > clipFrames : pass.durationInFrames !== clipFrames)) return false;
    if (clipFrames === null && !last) return false;
    reached += pass.durationInFrames;
  }
  return reached === total;
};

/** Which picture is up from when: a new cue each time the captions on screen change. */
const cuesFor = (texts: readonly TextItem[], total: number): CaptionCue[] => {
  if (texts.length === 0) return [];
  const edges = [...new Set([0, total, ...texts.flatMap((item) => [item.from, item.from + item.durationInFrames])])]
    .filter((frame) => frame >= 0 && frame <= total)
    .sort((a, b) => a - b);
  const cues: CaptionCue[] = [];
  let showing: string | null = null;
  for (const at of edges.slice(0, -1)) {
    const up = texts
      .filter((item) => item.from <= at && at < item.from + item.durationInFrames)
      .map((item) => item.id)
      .sort()
      .join("\n");
    if (up === showing) continue;
    cues.push({ from: at, frame: up ? at : null });
    showing = up;
  }
  return cues;
};

/**
 * The light plan for a timeline, or null when it isn't a plain loop (something moves, fades, or
 * sits above the clip that isn't standing text) and needs the full render.
 */
export const loopRenderPlan = (timeline: Timeline): LoopRenderPlan | null => {
  const total = timelineDurationInFrames(timeline);
  const shown = timeline.tracks.filter((track) => !track.hidden && track.items.length > 0);
  const drawn = shown.filter((track) => track.kind !== "audio");
  const [base, ...above] = drawn;
  if (!base || !base.items.every(isPlainPass)) return null;
  const passes = base.items as VideoItem[];
  const backgroundAssetId = passes[0]?.assetId;
  const background = timeline.assets.find((asset) => asset.id === backgroundAssetId);
  if (!backgroundAssetId || !background || background.kind !== "video") return null;
  if (passes.some((pass) => pass.assetId !== backgroundAssetId)) return null;
  if (!repeatsThroughout(passes, total, background.durationInFrames)) return null;

  const texts = above.flatMap((track) => track.items);
  if (!texts.every(standsStill)) return null;

  // One voice, from the first frame, as it is. The clip's own sound is off.
  const sounds = shown.filter((track) => track.kind === "audio" && !track.muted).flatMap((track) => track.items);
  const voice = sounds[0];
  if (sounds.length !== 1 || !voice || voice.kind !== "audio") return null;
  if (voice.from !== 0 || voice.trimStart !== 0 || voice.volume !== 1 || voice.fadeIn || voice.fadeOut || voice.speed || voice.levels?.length) return null;
  if (!base.muted && passes.some((pass) => pass.volume !== 0)) return null;

  return {
    durationInFrames: total,
    backgroundAssetId,
    voiceAssetId: voice.assetId,
    layer: { ...timeline, tracks: above, assets: [] },
    cues: cuesFor(texts, total),
  };
};

/** The frames of the caption layer that need drawing: one per caption picture. */
export const captionFrames = (cues: readonly CaptionCue[]) =>
  cues.flatMap((cue) => (cue.frame === null ? [] : [cue.frame]));

export const captionFileName = (frame: number | null) => (frame === null ? "blank.png" : `caption-${frame}.png`);

/**
 * The list ffmpeg reads the caption pictures from, each held until the next one starts.
 * The frame rate is set per picture so their times land exactly on the video's frames.
 */
export const captionScript = (cues: readonly CaptionCue[], durationInFrames: number, fps: number) => {
  const lines = ["ffconcat version 1.0"];
  cues.forEach((cue, index) => {
    const until = cues[index + 1]?.from ?? durationInFrames;
    lines.push(
      `file '${captionFileName(cue.frame)}'`,
      `option framerate ${fps}`,
      `duration ${(Math.max(1, until - cue.from) / fps).toFixed(6)}`,
    );
  });
  return `${lines.join("\n")}\n`;
};

/**
 * One ffmpeg pass: the clip repeated for the whole length and fitted to the frame, the caption
 * pictures over it, and the voice. Input 0 is the clip, 1 the voice, 2 the caption list.
 */
export const loopFfmpegArgs = (input: {
  background: string;
  voice: string;
  /** Path of the caption list, or null when there are no captions. */
  captions: string | null;
  output: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
}) => {
  const { width, height, fps } = input;
  const fitted = `[0:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p`;
  const filter = [
    // The captions are blended onto the clip as it is (format=yuv420). Letting the filter pick
    // the format converts every frame to RGB and back, which costs more than all the rest.
    input.captions ? `${fitted}[bg];[bg][2:v]overlay=0:0:eof_action=repeat:format=yuv420[v]` : `${fitted}[v]`,
    // The voice can end a moment before the last frame. Silence fills the rest.
    "[1:a]apad[a]",
  ].join(";");
  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-progress", "pipe:1", "-nostats",
    "-stream_loop", "-1", "-i", input.background,
    "-i", input.voice,
    // One thread reads the pictures: there are few of them, and more threads only hold more in memory.
    ...(input.captions ? ["-threads", "1", "-f", "concat", "-safe", "0", "-i", input.captions] : []),
    "-filter_complex", filter,
    "-map", "[v]",
    "-map", "[a]",
    "-t", (input.durationInFrames / fps).toFixed(3),
    "-r", String(fps),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
    "-movflags", "+faststart",
    input.output,
  ];
};

/** Seconds written so far, from a chunk of ffmpeg's `-progress` output. Null when the chunk has none. */
export const ffmpegProgressSeconds = (chunk: string) => {
  const matches = [...chunk.matchAll(/out_time_us=(\d+)/g)];
  const last = matches.at(-1)?.[1];
  return last ? Number(last) / 1_000_000 : null;
};
