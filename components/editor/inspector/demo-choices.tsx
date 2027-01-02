"use client";

import { Ban, ChevronDown } from "lucide-react";
import { memo, useId, useRef, useState } from "react";
import { FilmFrame, FilmThumb } from "@/components/demos/film-player";
import { noteAt, type Film } from "@/components/demos/film";
import { TimelineStrip } from "@/components/demos/timeline-strip";
import { useLessMotion, useMoment, useOnScreen } from "@/components/demos/use-moment";
import { cn } from "@/lib/utils";

const TILE = 92;

/** What stands where the words would be while nothing is picked. */
export const DEMO_HINT = "Point at one, or pick it, to see what it does.";

/** A tile's picture. Drawn once the tile has been on screen, since a panel can hold a lot of them. */
const TilePicture = memo(function TilePicture({ film, playing }: { film: Film | undefined; playing: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useOnScreen(box, "150px");
  return (
    <span ref={box} className="block aspect-video w-full overflow-hidden rounded-md bg-muted">
      {film ? (
        near || playing ? <FilmThumb film={film} playing={playing} width={TILE} /> : null
      ) : (
        <span className="grid size-full place-items-center text-muted-foreground"><Ban aria-hidden className="size-4" /></span>
      )}
    </span>
  );
});

/**
 * Choices shown as small pictures. One plays while the pointer or the keyboard is on it, and a line
 * below says what it does. `folded` shows only the picked one until it is opened.
 */
export function DemoChoices<T extends string>({
  label,
  options,
  value,
  filmOf,
  none = "None",
  folded = false,
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T | undefined;
  filmOf: (id: T) => Film | undefined;
  /** What the tile for "nothing picked" says. Null when there is no such choice. */
  none?: string | null;
  folded?: boolean;
  onPick: (value: T | undefined) => void;
}) {
  const [over, setOver] = useState<T | "none" | null>(null);
  const [open, setOpen] = useState(!folded);
  const listId = useId();
  const tiles: { id: T | undefined; name: string }[] = [...(none === null ? [] : [{ id: undefined, name: none }]), ...options];
  const described = over === "none" ? undefined : (over ?? value);
  const picked = options.find(({ id }) => id === value);

  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={label}>
      {folded ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-xs hover:bg-muted"
          onClick={() => setOpen(!open)}
        >
          <span className="font-medium">{label}</span>
          <span className="ml-auto text-muted-foreground">{picked?.name ?? none}</span>
          <ChevronDown aria-hidden className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      ) : (
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      )}
      {open ? (
        <div id={listId} className="flex flex-col gap-1.5">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2" onPointerLeave={() => setOver(null)}>
            {tiles.map(({ id, name }) => {
              const on = value === id;
              const key = id ?? "none";
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  className={cn(
                    "flex cursor-pointer flex-col gap-1 rounded-lg border p-1 text-start text-xs transition-colors",
                    on ? "border-primary bg-primary/15 text-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                  onPointerEnter={() => setOver(key)}
                  onFocus={() => setOver(key)}
                  onBlur={() => setOver(null)}
                  onClick={() => onPick(id)}
                >
                  <TilePicture film={id && filmOf(id)} playing={over === key} />
                  <span className="px-0.5 leading-4">{name}</span>
                </button>
              );
            })}
          </div>
          <p className="min-h-8 text-xs leading-4 text-muted-foreground">{(described && filmOf(described)?.says) || DEMO_HINT}</p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * One small demo beside a row of plain buttons: what the button under the pointer, or the picked one,
 * does. `sounds` adds its timeline, for a cut that is heard more than seen.
 */
export function DemoPreview({ film, playing, says = film.says, sounds = false }: { film: Film; playing: boolean; says?: string; sounds?: boolean }) {
  const lessMotion = useLessMotion();
  const moment = useMoment(film, playing && !lessMotion);
  const shown = playing ? moment : null;
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3">
      <FilmFrame film={film} t={shown?.t ?? null} width={112} />
      <p className="min-h-12 content-center text-xs leading-4 text-muted-foreground">{shown && sounds ? noteAt(film, shown.t) : says}</p>
      {sounds ? (
        <div className="col-span-2">
          <TimelineStrip film={film} t={shown?.t ?? null} />
        </div>
      ) : null}
    </div>
  );
}
