"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { FPS } from "@/lib/video/schema";
import { momentOf, type Film } from "./film";

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
const watchMotion = (changed: () => void) => {
  const query = matchMedia(LESS_MOTION);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** True for people who asked their device for less motion. */
export const useLessMotion = () => useSyncExternalStore(watchMotion, () => matchMedia(LESS_MOTION).matches, () => false);

/** Whether it is on screen, or within `margin` of it. A closed topic counts as off screen. */
export const useOnScreen = (ref: RefObject<Element | null>, margin = "0px") => {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setOn(entry!.isIntersecting), { rootMargin: margin });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, margin]);
  return on;
};

/** The moment of the film to draw. Starts from the beginning each time `film` changes, and holds while not playing. */
export const useMoment = (film: Film, playing: boolean) => {
  const [shown, setShown] = useState<{ film: Film; frame: number } | null>(null);
  const watched = useRef<{ film: Film; seconds: number } | null>(null);
  useEffect(() => {
    if (!playing) return;
    if (watched.current?.film !== film) watched.current = { film, seconds: 0 };
    const clock = watched.current;
    let last: number | null = null;
    let handle = requestAnimationFrame(function tick(now) {
      // A tab that was in the background carries on from where it was.
      if (last !== null) clock.seconds += Math.min(0.1, (now - last) / 1000);
      last = now;
      const frame = Math.floor(clock.seconds * FPS);
      setShown((before) => (before?.film === film && before.frame === frame ? before : { film, frame }));
      handle = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(handle);
  }, [film, playing]);
  return shown?.film === film ? momentOf(film, shown.frame / FPS) : null;
};
