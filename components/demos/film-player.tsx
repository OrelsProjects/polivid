"use client";

import { Pause, Play } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { noteAt, type Film } from "./film";
import { Poster, Stage } from "./stage";
import { TimelineStrip } from "./timeline-strip";
import { useLessMotion, useMoment, useOnScreen } from "./use-moment";

const describe = (film: Film) => [film.says, ...(film.notes ?? []).map(([, note]) => note)].join(" ");

/** A demo with its timeline and what to notice. Plays by itself while it is on screen, unless less motion is asked for or its light flickers. */
export function FilmPlayer({ film }: { film: Film }) {
  const box = useRef<HTMLElement>(null);
  const onScreen = useOnScreen(box);
  const lessMotion = useLessMotion();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const wanted = chosen ?? !(lessMotion || film.flickers);
  const moment = useMoment(film, wanted && onScreen);
  const t = moment?.t ?? film.poster;

  return (
    <figure ref={box} className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="relative aspect-video" role="img" aria-label={describe(film)}>
        {moment ? <Stage film={film} t={t} width={640} /> : <Poster film={film} width={640} />}
        {moment?.slowed ? <span className="absolute top-3 right-3 rounded-md bg-black/75 px-2 py-1 text-xs font-medium text-white">Slowed down</span> : null}
      </div>
      <figcaption className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="flex items-center gap-3">
          <Button type="button" variant="secondary" size="icon" className="size-11" aria-label={wanted ? "Pause the demo" : "Play the demo"} onClick={() => setChosen(!wanted)}>
            {wanted ? <Pause /> : <Play />}
          </Button>
          <p aria-hidden className="min-h-12 flex-1 content-center text-sm leading-6 text-foreground">{film.flickers && !moment ? "This demo has flickering light. Press play to see it." : noteAt(film, t)}</p>
        </div>
        <TimelineStrip film={film} t={t} />
      </figcaption>
    </figure>
  );
}

/** A small picture of one moment of a demo, or what stands for it. Decoration beside words, so a screen reader skips it. */
export function FilmFrame({ film, t, width, className }: { film: Film; t: number | null; width: number; className?: string }) {
  return (
    <span aria-hidden className={cn("relative block aspect-video overflow-hidden rounded-md bg-black", className)}>
      {t === null ? <Poster film={film} width={width} /> : <Stage film={film} t={t} width={width} />}
    </span>
  );
}

/** A still picture of a demo that plays while `playing`. */
export function FilmThumb({ film, playing, width = 128, className }: { film: Film; playing: boolean; width?: number; className?: string }) {
  const lessMotion = useLessMotion();
  const moment = useMoment(film, playing && !lessMotion);
  return <FilmFrame film={film} t={playing && moment ? moment.t : null} width={width} className={className} />;
}
