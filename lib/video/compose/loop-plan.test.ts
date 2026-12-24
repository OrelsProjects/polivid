import assert from "node:assert/strict";
import test from "node:test";
import { timelineDurationInFrames, type TextItem, type Timeline } from "@/lib/editor/schema";
import { FPS } from "@/lib/video/schema";
import { captionFileName, captionFrames, captionScript, ffmpegProgressSeconds, loopFfmpegArgs, loopRenderPlan } from "./loop-plan";
import { buildLoopTimeline, buildStillsTimeline } from "./timeline";

const beats = [
  { say: "Sleep is not downtime.", seconds: 1.8 },
  { say: "While you rest, your brain replays the day, files what matters, and throws the rest away.", seconds: 6.4, pause: 0.5 },
  { say: "So go to bed.", seconds: 1.2 },
];

const loop = (captions = true, seconds = 3) =>
  buildLoopTimeline({
    jobId: "job-1",
    format: "9:16",
    beats,
    captions,
    background: { source: { type: "library", id: "midnight" }, seconds, name: "Midnight" },
  });

const texts = (timeline: Timeline) =>
  timeline.tracks.flatMap((track) => track.items).filter((item): item is TextItem => item.kind === "text");

const change = (timeline: Timeline, trackId: string, edit: (item: Timeline["tracks"][number]["items"][number]) => unknown): Timeline => ({
  ...timeline,
  tracks: timeline.tracks.map((track) =>
    track.id === trackId ? { ...track, items: track.items.map((item, index) => (index === 0 ? ({ ...item, ...(edit(item) as object) } as typeof item) : item)) } : track,
  ),
});

test("a voiceover over a loop takes the light render", () => {
  const timeline = loop();
  const plan = loopRenderPlan(timeline);
  assert.ok(plan);
  assert.equal(plan.durationInFrames, timelineDurationInFrames(timeline));
  assert.equal(plan.backgroundAssetId, "loop");
  assert.equal(plan.voiceAssetId, "voice");
  // The layer is the captions alone: no clip, no sound, nothing to fetch.
  assert.deepEqual(plan.layer.tracks.map((track) => track.id), ["captions"]);
  assert.deepEqual(plan.layer.assets, []);
});

test("each caption is drawn once, and is up for exactly the frames it has in the timeline", () => {
  const timeline = loop();
  const plan = loopRenderPlan(timeline)!;
  const captions = texts(timeline);
  // One picture per caption, far fewer than the frames of the video.
  assert.equal(captionFrames(plan.cues).length, captions.length);
  assert.ok(captionFrames(plan.cues).length < plan.durationInFrames / 10);
  assert.equal(new Set(captionFrames(plan.cues)).size, captions.length);
  assert.equal(plan.cues[0]?.from, 0);
  for (const [index, cue] of plan.cues.entries()) {
    const until = plan.cues[index + 1]?.from ?? plan.durationInFrames;
    assert.ok(until > cue.from);
    // Frame by frame, the picture that is up shows what the timeline shows.
    for (let frame = cue.from; frame < until; frame += 1) {
      const up = captions.filter((item) => item.from <= frame && frame < item.from + item.durationInFrames).map((item) => item.id);
      const drawn = cue.frame === null ? [] : captions.filter((item) => item.from <= cue.frame! && cue.frame! < item.from + item.durationInFrames).map((item) => item.id);
      assert.deepEqual(drawn, up, `frame ${frame}`);
    }
  }
});

test("a pause shows nothing, and every caption frame is inside the caption layer", () => {
  const plan = loopRenderPlan(loop())!;
  assert.ok(plan.cues.some((cue) => cue.frame === null), "the pause after the second beat is blank");
  const layerFrames = timelineDurationInFrames(plan.layer);
  for (const frame of captionFrames(plan.cues)) assert.ok(frame < layerFrames);
});

test("with captions off nothing is drawn at all", () => {
  const plan = loopRenderPlan(loop(false));
  assert.ok(plan);
  assert.deepEqual(plan.cues, []);
  assert.deepEqual(captionFrames(plan.cues), []);
});

test("anything that moves, fades, or isn't a plain loop takes the full render", () => {
  const timeline = loop();
  assert.equal(loopRenderPlan(change(timeline, "captions", () => ({ animationIn: { type: "fade", durationInFrames: 6 } }))), null);
  assert.equal(loopRenderPlan(change(timeline, "captions", () => ({ transitionIn: { type: "fade", durationInFrames: 6 } }))), null);
  assert.equal(
    loopRenderPlan(change(timeline, "captions", (item) => ({ style: { ...(item as TextItem).style, activeWord: { color: "#FFD400" } } }))),
    null,
  );
  assert.equal(loopRenderPlan(change(timeline, "loop", () => ({ opacity: 0.5 }))), null);
  assert.equal(loopRenderPlan(change(timeline, "loop", () => ({ trimStart: 12 }))), null);
  assert.equal(loopRenderPlan(change(timeline, "loop", () => ({ volume: 1 }))), null);
  assert.equal(loopRenderPlan(change(timeline, "loop", () => ({ durationInFrames: 40 }))), null);
  assert.equal(loopRenderPlan(change(timeline, "voice", () => ({ fadeIn: 10 }))), null);
  assert.equal(loopRenderPlan(change(timeline, "voice", () => ({ volume: 0.5 }))), null);
  // Animated stills are pictures that move, not a loop.
  const stills = buildStillsTimeline({
    jobId: "job-1",
    format: "9:16",
    beats: beats.map((beat, index) => ({ ...beat, imageKey: `uploads/u1/${index}.png` })),
    captions: true,
  });
  assert.equal(loopRenderPlan(stills), null);
});

test("the caption list holds each picture until the next, on exact frames", () => {
  const plan = loopRenderPlan(loop())!;
  const script = captionScript(plan.cues, plan.durationInFrames, FPS);
  const lines = script.trim().split("\n");
  assert.equal(lines[0], "ffconcat version 1.0");
  const files = lines.filter((line) => line.startsWith("file "));
  const durations = lines.filter((line) => line.startsWith("duration ")).map((line) => Number(line.slice(9)));
  assert.equal(files.length, plan.cues.length);
  assert.equal(lines.filter((line) => line === `option framerate ${FPS}`).length, plan.cues.length);
  assert.deepEqual(files, plan.cues.map((cue) => `file '${captionFileName(cue.frame)}'`));
  // The durations add up to the whole video, and each start lands on its frame.
  let at = 0;
  plan.cues.forEach((cue, index) => {
    assert.equal(Math.round(at * FPS), cue.from);
    at += durations[index] ?? 0;
  });
  assert.equal(Math.round(at * FPS), plan.durationInFrames);
  assert.equal(captionFileName(null), "blank.png");
  assert.equal(captionFileName(42), "caption-42.png");
});

test("ffmpeg repeats the clip, fits it to the frame, and lays captions and voice on", () => {
  const base = { background: "/tmp/bg.mp4", voice: "/tmp/voice.mp3", output: "/tmp/out.mp4", width: 1080, height: 1920, fps: FPS, durationInFrames: 2700 };
  const args = loopFfmpegArgs({ ...base, captions: "/tmp/captions.ffconcat" });
  // The loop option belongs to the clip, the first input.
  assert.deepEqual(args.slice(args.indexOf("-stream_loop"), args.indexOf("-stream_loop") + 4), ["-stream_loop", "-1", "-i", "/tmp/bg.mp4"]);
  assert.equal(args.filter((arg) => arg === "-i").length, 3);
  const filter = args[args.indexOf("-filter_complex") + 1] ?? "";
  assert.ok(filter.includes("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920"));
  // Blended onto the clip as it is: no trip through RGB for every frame.
  assert.ok(filter.includes("[bg][2:v]overlay=0:0:eof_action=repeat:format=yuv420[v]"));
  assert.ok(!filter.includes("format=auto"));
  assert.ok(filter.includes("[1:a]apad[a]"));
  assert.equal(args[args.indexOf("-t") + 1], "90.000");
  assert.equal(args.at(-1), "/tmp/out.mp4");

  const plain = loopFfmpegArgs({ ...base, captions: null });
  assert.equal(plain.filter((arg) => arg === "-i").length, 2);
  assert.ok(!(plain[plain.indexOf("-filter_complex") + 1] ?? "").includes("overlay"));
});

test("progress is read from ffmpeg's own report", () => {
  assert.equal(ffmpegProgressSeconds("frame=30\nout_time_us=1000000\nprogress=continue\n"), 1);
  assert.equal(ffmpegProgressSeconds("out_time_us=1000000\nprogress=continue\nout_time_us=2500000\n"), 2.5);
  assert.equal(ffmpegProgressSeconds("frame=30\n"), null);
});
