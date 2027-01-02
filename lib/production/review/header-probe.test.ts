import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { probeFile } from "./ffmpeg";
import { probeHeader } from "./header-probe";

const execFileAsync = promisify(execFile);
let dir = "";
let server: Server;
let sent = 0;
const PIECE = 64 * 1024;

const picture = ["-f", "lavfi", "-i", "testsrc=size=320x240:rate=30:duration=3"];
const tone = ["-f", "lavfi", "-i", "sine=frequency=440:duration=3"];
const make = async (name: string, args: string[]) => {
  await execFileAsync("ffmpeg", ["-v", "error", "-y", ...args, path.join(dir, name)]);
  return name;
};

/** Every type people can upload, and the awkward kinds of each. */
const FILES: [name: string, args: string[]][] = [
  ["tagged.mp3", [...tone, "-c:a", "libmp3lame", "-b:a", "128k"]],
  ["untagged.mp3", [...tone, "-c:a", "libmp3lame", "-b:a", "128k", "-write_xing", "0", "-id3v2_version", "0"]],
  ["variable.mp3", [...tone, "-c:a", "libmp3lame", "-q:a", "5"]],
  ["sound.wav", tone],
  ["sound.aac", [...tone, "-c:a", "aac"]],
  ["sound.m4a", [...tone, "-c:a", "aac"]],
  ["front.mp4", [...picture, ...tone, "-c:v", "libx264", "-c:a", "aac", "-shortest", "-movflags", "+faststart"]],
  ["end.mp4", [...picture, "-c:v", "libx264"]],
  ["clip.mov", [...picture, ...tone, "-c:v", "libx264", "-c:a", "aac", "-shortest"]],
  ["clip.webm", [...picture, ...tone, "-c:v", "libvpx-vp9", "-b:v", "200k", "-c:a", "libopus", "-shortest"]],
];

before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "header-probe-"));
  await Promise.all(FILES.map(([name, args]) => make(name, args)));
  await writeFile(path.join(dir, "notes.mp3"), "not a sound at all, just some words");
  // Answers byte ranges the way S3 does, in paced pieces, and stops when the reader hangs up.
  server = createServer(async (request, response) => {
    const bytes = await readFile(path.join(dir, path.basename(new URL(request.url!, "http://x").pathname))).catch(() => null);
    if (!bytes) return void response.writeHead(404).end();
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    const from = range ? Number(range[1]) : 0;
    const to = range?.[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1;
    const part = bytes.subarray(from, to + 1);
    response.writeHead(range ? 206 : 200, {
      "Content-Length": part.length,
      "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${from}-${to}/${bytes.length}` } : {}),
    });
    for (let at = 0; at < part.length && !response.destroyed; at += PIECE) {
      const piece = part.subarray(at, at + PIECE);
      sent += piece.length;
      response.write(piece);
      if (part.length > PIECE) await new Promise((resolve) => setTimeout(resolve, 2));
    }
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await rm(dir, { recursive: true, force: true });
});

const link = (name: string) => `http://127.0.0.1:${(server.address() as AddressInfo).port}/${name}?signature=x`;

const withoutFfprobe = async <Result>(work: () => Promise<Result>) => {
  const saved = process.env.PATH;
  process.env.PATH = path.join(dir, "nothing-here");
  try {
    return await work();
  } finally {
    process.env.PATH = saved;
  }
};

for (const [name] of FILES) {
  test(`${name} reads the same as with ffprobe, from a link and from disk`, async () => {
    const file = path.join(dir, name);
    const expected = await probeFile(file);
    const [fromLink, fromDisk] = await withoutFfprobe(async () => [await probeFile(link(name)), await probeFile(file)]);
    for (const actual of [fromLink!, fromDisk!]) {
      assert.ok(Math.abs(actual.durationSec - 3) < 0.15, `length ${actual.durationSec}, and ffprobe says ${expected.durationSec}`);
      assert.equal(actual.width, expected.width);
      assert.equal(actual.height, expected.height);
      assert.equal(actual.hasAudio, expected.hasAudio);
      assert.equal(actual.hasVideo, expected.hasVideo);
    }
  });
}

test("a phone clip stored on its side reads as it is shown", async () => {
  await execFileAsync("ffmpeg", ["-v", "error", "-y", "-display_rotation", "90", "-i", path.join(dir, "front.mp4"), "-c", "copy", path.join(dir, "turned.mp4")]);
  const probe = await probeHeader(link("turned.mp4"));
  assert.deepEqual([probe?.width, probe?.height], [240, 320]);
});

test("only the parts it needs are fetched", async () => {
  await make("big.mp4", ["-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=4", "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "24M", "-minrate", "24M", "-maxrate", "24M", "-bufsize", "24M", "-x264-params", "nal-hrd=cbr"]);
  const { length } = await readFile(path.join(dir, "big.mp4"));
  sent = 0;
  const probe = await probeHeader(link("big.mp4"));
  assert.ok(probe && Math.abs(probe.durationSec - 4) < 0.1);
  assert.ok(length > 8_000_000 && sent < length / 2, `sent ${sent} of ${length}`);
});

test("a file that isn't media, or isn't there, is reported and doesn't hang", async () => {
  assert.equal(await probeHeader(link("notes.mp3")), null);
  await assert.rejects(probeHeader(link("missing.mp3")));
  await withoutFfprobe(async () => assert.rejects(probeFile(link("notes.mp3"))));
});
