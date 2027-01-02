"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FilmPlayer, FilmThumb } from "./film-player";
import { TOPIC_FILMS } from "./films/topics";
import { useOnScreen } from "./use-moment";

/** The demo inside an open topic. */
export function TopicPlayer({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const near = useOnScreen(box, "200px");
  const [met, setMet] = useState(false);
  if (near && !met) setMet(true);
  return <div ref={box}>{met ? <FilmPlayer film={TOPIC_FILMS[id]!} /> : <div className="aspect-video rounded-xl bg-card" />}</div>;
}

/** One player and a row of names to choose what it shows. */
export function TopicPicker({ topics }: { topics: readonly { id: string; title: string }[] }) {
  const [picked, setPicked] = useState(topics[0]!);
  return (
    <div>
      <FilmPlayer film={TOPIC_FILMS[picked.id]!} />
      <div role="group" aria-label="Choose a demo" className="mt-3 flex flex-wrap gap-2">
        {topics.map((topic) => (
          <Button
            key={topic.id}
            type="button"
            variant={topic.id === picked.id ? "default" : "secondary"}
            className="h-11 px-4 sm:h-9 sm:px-3"
            aria-pressed={topic.id === picked.id}
            onClick={() => setPicked(topic)}
          >
            {topic.title}
          </Button>
        ))}
      </div>
      <p className="mt-3 text-sm">
        <a href={`#${picked.id}`} className="underline underline-offset-4 hover:text-foreground">
          How to make a {picked.title.toLowerCase().replace("j-", "J-").replace("l-", "L-")}
        </a>
      </p>
    </div>
  );
}

/** The picture beside a closed topic. Plays while the pointer or the keyboard is on the topic's row. */
export function TopicThumb({ id }: { id: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useOnScreen(box, "400px");
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const row = box.current?.closest("summary");
    if (!row) return;
    const play = () => setPlaying(true);
    const stop = () => setPlaying(false);
    row.addEventListener("pointerenter", play);
    row.addEventListener("pointerleave", stop);
    row.addEventListener("focus", play);
    row.addEventListener("blur", stop);
    return () => {
      row.removeEventListener("pointerenter", play);
      row.removeEventListener("pointerleave", stop);
      row.removeEventListener("focus", play);
      row.removeEventListener("blur", stop);
    };
  }, []);

  return (
    <span ref={box} className="block size-full">
      {near ? <FilmThumb film={TOPIC_FILMS[id]!} playing={playing} className="rounded-lg" /> : null}
    </span>
  );
}
