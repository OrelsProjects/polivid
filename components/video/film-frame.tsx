import { useEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { filmPage, type FilmProps } from "@/lib/video/film/page";

/** Draws a film one frame at a time inside its sealed page. Used by the renderer only, never in the app. */
export function FilmFrame(props: FilmProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = frame / fps;
  const page = useMemo(() => filmPage(props), [props]);
  const box = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [opening] = useState(() => delayRender("Opening the film"));

  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source !== box.current?.contentWindow) return;
      if (event.data?.film === "failed") cancelRender(new Error(`Film: ${event.data.error}`));
      if (event.data?.film !== "ready") return;
      setReady(true);
      continueRender(opening);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [opening]);

  useEffect(() => {
    if (!ready) return;
    const drawing = delayRender(`Drawing the film at ${time.toFixed(2)}s`);
    const hear = (event: MessageEvent) => {
      if (event.source !== box.current?.contentWindow || event.data?.film !== "drawn" || event.data.at !== time) return;
      // Two frames later the browser has put the drawing on screen.
      requestAnimationFrame(() => requestAnimationFrame(() => continueRender(drawing)));
    };
    window.addEventListener("message", hear);
    box.current?.contentWindow?.postMessage({ draw: time }, "*");
    return () => {
      window.removeEventListener("message", hear);
      continueRender(drawing);
    };
  }, [ready, time]);

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <iframe ref={box} title="Film" sandbox="allow-scripts" srcDoc={page} style={{ border: 0, width: props.width, height: props.height }} />
    </AbsoluteFill>
  );
}
