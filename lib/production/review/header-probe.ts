import type { Input } from "mediabunny";
import type { MediaProbe } from "./ffmpeg";

/** A file over the network gets this long in all. Uploads are at most 20 MB. */
const TIMEOUT_MS = 20_000;
const RETRY_AFTER_SECONDS = 0.3;
const MAX_RETRIES = 2;

const isUrl = (source: string) => /^https?:\/\//i.test(source);

const read = async (input: Input): Promise<MediaProbe | null> => {
  if (!(await input.canRead())) return null;
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
  if (!video && !audio) return null;
  const [durationSec, width, height, videoCodec, audioCodec] = await Promise.all([
    input.computeDuration(),
    video?.getDisplayWidth(),
    video?.getDisplayHeight(),
    video?.getCodec(),
    audio?.getCodec(),
  ]);
  return {
    durationSec,
    width: width ?? null,
    height: height ?? null,
    fps: null,
    hasAudio: Boolean(audio),
    hasVideo: Boolean(video),
    codec: videoCodec ?? audioCodec ?? null,
  };
};

/**
 * Reads a sound or video's length, size, and tracks with no ffprobe, from a path or a link. From a link it
 * fetches only the parts it needs. Covers every type people can upload: MP3, WAV, AAC, M4A, MP4, MOV, WebM.
 * The size is the one it is shown at, so a phone clip stored on its side reads as upright. Frame rate is not
 * read. Null when it is none of these.
 */
export const probeHeader = async (source: string): Promise<MediaProbe | null> => {
  const { ADTS, FilePathSource, Input, MP3, MP4, QTFF, UrlSource, WAVE, WEBM } = await import("mediabunny");
  const input = new Input({
    formats: [MP4, QTFF, WEBM, MP3, WAVE, ADTS],
    source: isUrl(source)
      ? new UrlSource(source, {
          getRetryDelay: (attempts) => (attempts < MAX_RETRIES ? RETRY_AFTER_SECONDS : null),
          handleUnhandledError: () => undefined,
        })
      : new FilePathSource(source),
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("Reading the file took too long.")), TIMEOUT_MS);
  });
  try {
    return await Promise.race([read(input), tooSlow]);
  } finally {
    clearTimeout(timer);
    input.dispose();
  }
};

/** Whether `probeFile` was given a link, which only ffprobe and `probeHeader` can open. */
export const isMediaLink = isUrl;
