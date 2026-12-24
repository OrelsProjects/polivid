import "server-only";
import { randomUUID } from "node:crypto";
import { songDraftAudioKey } from "@/lib/music/song-draft";
import { putVideoMedia, videoMediaResponse } from "@/lib/video/media-store";
import type { ListenItem } from "./link";

const voicePreviewKey = (id: string) => `voice-previews/${id}.mp3`;

/** Keeps a designed voice's sample so it can be played from a link. Returns its id. */
export const saveVoicePreview = async (audioBase64: string) => {
  const id = randomUUID();
  await putVideoMedia(voicePreviewKey(id), new Uint8Array(Buffer.from(audioBase64, "base64")), "audio/mpeg");
  return id;
};

/** Streams the audio a listen link names. Null when the file is gone. */
export const listenResponse = (item: ListenItem, range: string | null) =>
  videoMediaResponse(item.kind === "song" ? songDraftAudioKey(item.id) : voicePreviewKey(item.id), "audio/mpeg", range, "private, max-age=3600");
