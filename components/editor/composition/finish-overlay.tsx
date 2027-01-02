import { useCurrentFrame } from "remotion";
import type { Finish } from "@/lib/editor/schema";
import type { VideoFormat } from "@/lib/video/schema";
import { FinishLayers } from "./finish-layers";

export function FinishOverlay(props: { finish: Finish | undefined; format: VideoFormat }) {
  const frame = useCurrentFrame();
  return <FinishLayers {...props} frame={frame} />;
}
