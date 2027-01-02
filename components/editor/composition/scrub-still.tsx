import { useLayoutEffect, useState, type CSSProperties } from "react";
import { usePicture } from "@/components/editor/use-picture";
import { loadScrubMeta, scrubFrameUrl, scrubIndexForTime } from "@/lib/editor/scrub-preview";

export function ScrubStill({
  videoId,
  time,
  style,
}: {
  videoId: string;
  time: number;
  /** How the picture sits in its box, the same as the clip itself. */
  style: CSSProperties;
}) {
  const [meta, setMeta] = useState<{ fps: number; count: number } | null>(null);

  useLayoutEffect(() => {
    let cancelled = false;
    void loadScrubMeta(videoId).then((next) => {
      if (!cancelled && next) setMeta(next);
    });
    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const index = meta ? scrubIndexForTime(time, meta.fps, meta.count) : -1;
  const src = usePicture(meta ? scrubFrameUrl(videoId, index) : null, "now");

  if (!src) {
    return <div style={{ width: "100%", height: "100%", background: "#111" }} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      draggable={false}
      style={style}
    />
  );
}
