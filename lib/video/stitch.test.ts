import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import test from "node:test";
import { probeFile } from "@/lib/production/review/ffmpeg";
import { lastFrameDataUrl, assembleSongVideo, layAudioAt, lineEndsAt, normalizeLoudness, shownToFinishLine, speechGaps, stitchClips } from "./stitch";

const execFileAsync = promisify(execFile);

const lavfiClip = async (dir: string, name: string, duration: number, silent: boolean) => {
  const file = path.join(dir, name);
  const args = [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `testsrc=size=320x240:rate=10:duration=${duration}`,
    ...(silent ? [] : ["-f", "lavfi", "-i", `sine=frequency=440:duration=${duration}`]),
    "-pix_fmt",
    "yuv420p",
    file,
  ];
  await execFileAsync("ffmpeg", args);
  return new Uint8Array(await readFile(file));
};

test("two clips, one silent, stitch into one file whose duration is the sum", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-stitch-test-"));
  try {
    const first = await lavfiClip(dir, "a.mp4", 2, false);
    const second = await lavfiClip(dir, "b.mp4", 3, true);
    const stitched = await stitchClips([first, second]);
    const file = path.join(dir, "out.mp4");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(file, stitched);
    const probe = await probeFile(file);
    assert.ok(probe.hasVideo);
    assert.ok(probe.hasAudio);
    assert.ok(Math.abs(probe.durationSec - 5) < 0.4);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a song laid under two clips stays one continuous track", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-song-assemble-"));
  try {
    const first = await lavfiClip(dir, "a.mp4", 2, true);
    const second = await lavfiClip(dir, "b.mp4", 2, true);
    const songFile = path.join(dir, "bed.wav");
    await execFileAsync("ffmpeg", ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=4", songFile]);
    const song = new Uint8Array(await readFile(songFile));
    const assembled = await assembleSongVideo({
      clips: [first, second],
      durations: [2, 2],
      song,
      words: [
        { text: "Coffee", startMs: 200, endMs: 700 },
        { text: "cold", startMs: 700, endMs: 1200 },
      ],
      showText: true,
    });
    const file = path.join(dir, "out.mp4");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(file, assembled);
    const probe = await probeFile(file);
    assert.ok(probe.hasVideo);
    assert.ok(probe.hasAudio);
    assert.ok(Math.abs(probe.durationSec - 4) < 0.4);
    const detected = await execFileAsync("ffmpeg", [
      "-i",
      file,
      "-af",
      "silencedetect=noise=-35dB:d=0.15",
      "-f",
      "null",
      "-",
    ]);
    assert.equal(`${detected.stdout}${detected.stderr}`.includes("silence_start"), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the last frame becomes a png data URL", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-frame-url-"));
  try {
    const clip = await lavfiClip(dir, "clip.mp4", 1, true);
    const dataUrl = await lastFrameDataUrl(clip);
    assert.ok(dataUrl.startsWith("data:image/png;base64,"));
    assert.ok(dataUrl.length > 100);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sound effects replace a clip's own sound and start at their times", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-sfx-test-"));
  try {
    const clip = await lavfiClip(dir, "talking.mp4", 4, false);
    const beepFile = path.join(dir, "beep.mp3");
    await execFileAsync("ffmpeg", ["-y", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.5", beepFile]);
    const beep = new Uint8Array(await readFile(beepFile));
    const out = await layAudioAt(clip, [{ bytes: beep, atSec: 1 }]);
    const file = path.join(dir, "out.mp4");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(file, out);
    const probe = await probeFile(file);
    assert.ok(Math.abs(probe.durationSec - 4) < 0.2);
    const { stderr } = await execFileAsync("ffmpeg", ["-i", file, "-af", "silencedetect=n=-50dB:d=0.3", "-f", "null", "-"]);
    // Silent until the effect at 1s, silent again after it: the clip's own tone is gone.
    assert.match(stderr, /silence_end: 1\.0/);
    assert.match(stderr, /silence_start: 1\.5/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a quiet video is brought up to social loudness, and a silent one is left alone", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-loud-test-"));
  try {
    const quietFile = path.join(dir, "quiet.mp4");
    await execFileAsync("ffmpeg", [
      "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=10:duration=4",
      "-f", "lavfi", "-i", "sine=frequency=440:duration=4", "-af", "volume=-30dB", "-pix_fmt", "yuv420p", quietFile,
    ]);
    const loud = await normalizeLoudness(new Uint8Array(await readFile(quietFile)));
    const loudFile = path.join(dir, "loud.mp4");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(loudFile, loud);
    const { stderr } = await execFileAsync("ffmpeg", ["-i", loudFile, "-af", "ebur128", "-f", "null", "-"]);
    const integrated = Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(stderr.split("Summary:").pop() ?? "")?.[1]);
    assert.ok(Math.abs(integrated - -14) <= 1.5, `${integrated} LUFS is about -14`);

    const silent = await lavfiClip(dir, "silent.mp4", 2, true);
    assert.equal(await normalizeLoudness(silent), silent);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a line is found ending at the first pause from its planned end, so a pause inside it doesn't cut it", () => {
  const gaps = speechGaps("silence_start: 1.1\nsilence_end: 1.5\nsilence_start: 3.2\nsilence_end: 3.9\nsilence_start: 4.6\n");
  assert.deepEqual(gaps, [[1.1, 1.5], [3.2, 3.9], [4.6, null]]);
  assert.equal(lineEndsAt(gaps, 2.1), 3.2, "the pause at 1.1s is mid-line");
  assert.equal(lineEndsAt(gaps, 3.5), 3.2, "already in the pause after the line");
  assert.equal(lineEndsAt(speechGaps("silence_start: 1.1\nsilence_end: 1.5\n"), 2.1), null, "no pause after it: the line runs to the end");
  // Shot 3 of a real skit: quiet while the action played, the line from 2.77s to 4.5s.
  const late = speechGaps("silence_start: 0\nsilence_end: 2.77\nsilence_start: 4.5\n");
  assert.equal(lineEndsAt(late, 1.36), 4.5, "the quiet before the line starts is not its end");
  assert.equal(lineEndsAt(speechGaps("silence_start: 0\n"), 1), null, "no speech at all");
});

test("a shot is kept on screen until the model has finished saying its line, never past the clip", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-line-test-"));
  try {
    const clip = async (name: string, speakFor: number) => {
      const file = path.join(dir, name);
      await execFileAsync("ffmpeg", [
        "-y", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=10:duration=5",
        "-f", "lavfi", "-i", "sine=frequency=300:duration=5", "-af", `volume=enable='gt(t,${speakFor})':volume=0`,
        "-pix_fmt", "yuv420p", "-shortest", file,
      ]);
      return new Uint8Array(await readFile(file));
    };
    const slow = await clip("slow.mp4", 3.2);
    const kept = await shownToFinishLine(slow, 2.5, 5);
    assert.ok(kept > 3.2 && kept < 3.8, `${kept}s keeps the line that ran past 2.5s`);
    assert.equal(await shownToFinishLine(slow, 4, 5), 4, "a line done early keeps its planned length");
    assert.equal(await shownToFinishLine(await clip("long.mp4", 9), 2.5, 5), 5, "a line still going at the end keeps the whole clip");
    const silent = await lavfiClip(dir, "silent.mp4", 2, true);
    assert.equal(await shownToFinishLine(silent, 1.5, 2), 1.5);
    assert.equal(await shownToFinishLine(slow, 1.5, 5, 4.2), 4.5, "a transcript's last word sets the end");
    assert.equal(await shownToFinishLine(slow, 1.5, 5, 4.9), 5, "never past the clip");
    assert.equal(await shownToFinishLine(slow, 2.5, 5, 1.2), 2.5, "a line done early keeps its planned length");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
