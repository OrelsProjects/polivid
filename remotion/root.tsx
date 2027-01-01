import { Composition } from "remotion";
import { TimelineComposition, type TimelineCompositionProps } from "@/components/editor/composition/timeline-composition";
import { FilmFrame } from "@/components/video/film-frame";
import type { FilmProps } from "@/lib/video/film/page";
import { emptyTimeline, TimelineSchema, timelineDurationInFrames } from "@/lib/editor/schema";
import { FPS, dimensionsFor } from "@/lib/video/schema";

const fallback: TimelineCompositionProps = {
  timeline: emptyTimeline("9:16"),
  assetUrls: {},
};

const TimelineVideo = (props: Record<string, unknown>) => {
  const parsed = TimelineSchema.safeParse(props.timeline);
  const timeline = parsed.success ? parsed.data : fallback.timeline;
  const assetUrls =
    props.assetUrls && typeof props.assetUrls === "object" && !Array.isArray(props.assetUrls)
      ? (props.assetUrls as Record<string, string>)
      : {};
  const labels = props.labels && typeof props.labels === "object" ? (props.labels as Record<string, string>) : undefined;
  return <TimelineComposition timeline={timeline} assetUrls={assetUrls} transparent={props.transparent === true} labels={labels} />;
};

const emptyFilm: FilmProps = { code: "const film = () => () => {};", words: [], seconds: 1, width: 1080, height: 1920 };
const Film = (props: Record<string, unknown>) => <FilmFrame {...(props as unknown as FilmProps)} />;

export const RemotionRoot = () => (
  <>
    <Composition
      id="Film"
      component={Film}
      durationInFrames={FPS}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={emptyFilm as unknown as Record<string, unknown>}
      calculateMetadata={({ props }) => {
        const { seconds, width, height } = props as unknown as FilmProps;
        return { durationInFrames: Math.max(1, Math.round(seconds * FPS)), fps: FPS, width, height };
      }}
    />
    <Composition
      id="Timeline"
      component={TimelineVideo}
      durationInFrames={FPS}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={fallback}
      calculateMetadata={({ props }) => {
        const parsed = TimelineSchema.safeParse(props.timeline);
        const timeline = parsed.success ? parsed.data : fallback.timeline;
        const { width, height } = dimensionsFor(timeline.format);
        return {
          durationInFrames: timelineDurationInFrames(timeline),
          fps: FPS,
          width,
          height,
        };
      }}
    />
  </>
);
