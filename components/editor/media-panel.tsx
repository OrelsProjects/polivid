"use client";

import { Layers, ListEnd, Loader2, Search, Type } from "lucide-react";
import { useState } from "react";
import { MediaUpload } from "@/components/media-upload";
import { Button } from "@/components/ui/button";
import { appendAtMainTrackEnd, placeOverMainTrack } from "@/lib/editor/append-shot";
import { browserAssetUrl } from "@/lib/editor/asset-url";
import {
  addAsset,
  addItem,
  createAudioItem,
  createImageItem,
  createTextItem,
  createVideoItem,
} from "@/lib/editor/operations";
import { framesFromSeconds } from "@/lib/editor/timecode";
import type { LibraryVideo } from "@/lib/editor/types";
import { findItem, newId, type Asset, type AssetKind } from "@/lib/editor/schema";
import { isAudioKey, isVideoKey } from "@/lib/storage/upload-key";
import { selectEditorDocument } from "@/lib/store/editor-slice";
import { useAppStore } from "@/lib/store/hooks";
import { useEditorActions, useGetEditorPlayback } from "./editor-provider";

/** A clip's own length and size. Rejects when the browser can't read the file. */
const videoFacts = (url: string) =>
  new Promise<{ seconds: number; width: number; height: number }>((resolve, reject) => {
    const element = document.createElement("video");
    element.preload = "metadata";
    element.onloadedmetadata = () => {
      if (Number.isFinite(element.duration) && element.duration > 0 && element.videoWidth > 0) {
        resolve({ seconds: element.duration, width: element.videoWidth, height: element.videoHeight });
      } else reject(new Error("Couldn't read that video."));
      // Lets go of the connection, which a page full of clips runs out of.
      element.removeAttribute("src");
      element.load();
    };
    element.onerror = () => reject(new Error("Couldn't read that video."));
    element.src = url;
  });

const durationOf = (url: string) =>
  new Promise<number>((resolve, reject) => {
    const element = document.createElement("audio");
    element.preload = "metadata";
    element.src = url;
    element.onloadedmetadata = () => resolve(Number.isFinite(element.duration) ? element.duration : 3);
    element.onerror = () => reject(new Error("Couldn't read that file."));
  });

const imageSize = (url: string) =>
  new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image();
    const succeed = () => {
      if (image.naturalWidth > 0) resolve({ width: image.naturalWidth, height: image.naturalHeight });
      else reject(new Error("Couldn't read that picture."));
    };
    image.onload = succeed;
    image.onerror = () => reject(new Error("Couldn't read that picture."));
    image.src = url;
    if (image.complete) succeed();
  });

/** Where one of the project's videos goes: after the last clip, or over the video at the playhead. */
type VideoPlace = "end" | "over";

/** Puts uploads and the project's other videos on the timeline. */
const useAddMedia = () => {
  const store = useAppStore();
  const getPlayback = useGetEditorPlayback();
  const actions = useEditorActions();
  const playheadFrame = () => getPlayback().playheadFrame;

  /** Read when it's needed: reading a file takes a moment, and edits made meanwhile must stay. */
  const currentTimeline = () => {
    const document = selectEditorDocument(store.getState());
    if (!document) throw new Error("The editor is closed.");
    return document.history.present.timeline;
  };

  const addAssetItem = (asset: Asset, kind: AssetKind) => {
    let next = addAsset(currentTimeline(), asset);
    if (kind === "video") next = addItem(next, createVideoItem(asset, playheadFrame()));
    if (kind === "image") next = addItem(next, createImageItem(asset, playheadFrame()));
    if (kind === "audio") next = addItem(next, createAudioItem(asset, playheadFrame()));
    actions.applyTimeline(next);
  };

  const addUpload = async (key: string | null, expected: AssetKind) => {
    if (!key) return;
    const asset: Asset = {
      id: newId(),
      kind: expected,
      source: { type: "upload", key },
      name: key.slice(key.lastIndexOf("/") + 1),
      durationInFrames: null,
      width: null,
      height: null,
    };
    const url = browserAssetUrl(asset);
    try {
      if (expected === "image") {
        const size = await imageSize(url);
        asset.width = size.width;
        asset.height = size.height;
      } else {
        if (expected === "video") {
          const facts = await videoFacts(url);
          asset.durationInFrames = framesFromSeconds(facts.seconds);
          asset.width = facts.width;
          asset.height = facts.height;
        } else asset.durationInFrames = framesFromSeconds(await durationOf(url));
      }
    } catch {
      asset.durationInFrames = framesFromSeconds(3);
    }
    addAssetItem(asset, expected);
  };

  const addLibraryVideo = async (video: LibraryVideo, place: VideoPlace) => {
    const asset: Asset = {
      id: newId(),
      kind: "video",
      source: { type: "video", videoId: video.id },
      name: video.title,
      durationInFrames: framesFromSeconds(video.length),
      width: null,
      height: null,
    };
    // The file can be a little longer or shorter than what was asked for.
    const facts = await videoFacts(browserAssetUrl(asset)).catch(() => null);
    if (facts) Object.assign(asset, { durationInFrames: framesFromSeconds(facts.seconds), width: facts.width, height: facts.height });
    const timeline = currentTimeline();
    const added = place === "end" ? appendAtMainTrackEnd(timeline, asset) : placeOverMainTrack(timeline, asset, playheadFrame());
    actions.applyTimeline(added.timeline);
    // Shows the clip that was added. Selecting it would close this list, and there may be more to add.
    actions.setPlayhead(findItem(added.timeline, added.itemId)?.item.from ?? 0);
  };

  const addTitle = () => actions.applyTimeline(addItem(currentTimeline(), createTextItem(playheadFrame())));

  return { addUpload, addLibraryVideo, addTitle };
};

/** One of the project's videos, with the two ways to add it. */
function LibraryVideoTile({ video, onAdd }: { video: LibraryVideo; onAdd: (place: VideoPlace) => Promise<void> }) {
  const [adding, setAdding] = useState<VideoPlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noPoster, setNoPoster] = useState(false);

  const handleAdd = async (place: VideoPlace) => {
    setAdding(place);
    setError(null);
    try {
      await onAdd(place);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't add that video.");
    } finally {
      setAdding(null);
    }
  };

  return (
    <li className="flex flex-col self-start overflow-hidden rounded-xl border border-border bg-background">
      <div className="relative aspect-video overflow-hidden bg-muted">
        {noPoster ? null : (
          // eslint-disable-next-line @next/next/no-img-element -- a signed-in still, already small
          <img
            src={`/api/videos/${video.id}/poster`}
            alt=""
            loading="lazy"
            draggable={false}
            onError={() => setNoPoster(true)}
            className="absolute inset-0 size-full object-contain"
          />
        )}
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {video.format} · {video.length}s
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2">
        <span className="line-clamp-2 flex-1 text-xs font-medium" title={video.title}>
          {video.title}
        </span>
        <div className="grid grid-cols-2 gap-1">
          <Button type="button" size="xs" variant="outline" disabled={adding !== null} aria-label={`Add ${video.title} to the end`} onClick={() => void handleAdd("end")}>
            {adding === "end" ? <Loader2 className="animate-spin" /> : <ListEnd />}
            To end
          </Button>
          <Button type="button" size="xs" variant="outline" disabled={adding !== null} aria-label={`Put ${video.title} over the video at the playhead`} onClick={() => void handleAdd("over")}>
            {adding === "over" ? <Loader2 className="animate-spin" /> : <Layers />}
            On top
          </Button>
        </div>
        {error ? (
          <p role="alert" className="text-[11px] text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
}

/** Uploads, and the project's other videos. */
export function MediaSection({ videos }: { videos: LibraryVideo[] }) {
  const { addUpload, addLibraryVideo } = useAddMedia();
  const [query, setQuery] = useState("");
  const playable = videos.filter((video) => video.hasFootage);
  const words = query.trim().toLowerCase();
  const found = words ? playable.filter((video) => video.title.toLowerCase().includes(words)) : playable;
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Videos in this project</h3>
        {playable.length === 0 ? (
          <p className="text-xs text-muted-foreground">Finished videos show up here.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">To end joins a video after the last clip. On top lays it over the video at the playhead.</p>
            <label className="flex h-9 items-center gap-2 rounded-xl border border-border px-3 focus-within:border-ring">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                aria-label="Search videos"
                placeholder={`Search ${playable.length} ${playable.length === 1 ? "video" : "videos"}`}
                onChange={(event) => setQuery(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
            {found.length === 0 ? <p className="text-xs text-muted-foreground">No video has that in its title.</p> : null}
            <ul className="grid max-h-[26rem] grid-cols-2 gap-2 overflow-y-auto">
              {found.map((video) => (
                <LibraryVideoTile key={video.id} video={video} onAdd={(place) => addLibraryVideo(video, place)} />
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <MediaUpload
          kind="image"
          librarySource="visual"
          libraryLayout="inline"
          label="Add picture or video"
          hint="JPEG, PNG, WebP, MP4, or WebM"
          mediaKey={null}
          onChange={(key) => {
            if (!key) return;
            const kind = isVideoKey(key) ? "video" : isAudioKey(key) ? "audio" : "image";
            void addUpload(key, kind);
          }}
        />
      </section>
    </div>
  );
}

/** Titles. Captions have their own section. */
export function TextSection() {
  const { addTitle } = useAddMedia();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">A title is added at the playhead. Select it on the timeline to change its words and look.</p>
      <Button type="button" variant="outline" className="w-full" onClick={addTitle}>
        <Type data-icon="inline-start" />
        Add title
      </Button>
    </div>
  );
}

/** Music, sound effects, and voice files. */
export function AudioSection() {
  const { addUpload } = useAddMedia();
  return <MediaUpload kind="audio" label="Add audio" hint="MP3 or WAV" mediaKey={null} onChange={(key) => void addUpload(key, "audio")} />;
}
