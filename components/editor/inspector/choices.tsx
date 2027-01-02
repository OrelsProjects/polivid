"use client";

import { useState } from "react";
import type { Film } from "@/components/demos/film";
import { Button } from "@/components/ui/button";
import { DEMO_HINT, DemoPreview } from "./demo-choices";

/** A row of small buttons with one picked, or none. With `filmOf`, a small demo shows what each one does. */
export function Choices<T extends string>({
  label,
  options,
  value,
  none = "None",
  filmOf,
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T | undefined;
  /** What the button for "nothing picked" says. */
  none?: string;
  filmOf?: (id: T) => Film | undefined;
  onPick: (value: T | undefined) => void;
}) {
  const [over, setOver] = useState<T | undefined>();
  const film = filmOf?.(over ?? value ?? options[0]!.id);
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-label={label}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {film ? <DemoPreview film={film} playing={over !== undefined} says={over || value ? undefined : DEMO_HINT} /> : null}
      <div className="flex flex-wrap gap-1" onPointerLeave={() => setOver(undefined)}>
        {[{ id: undefined, name: none }, ...options].map((option) => (
          <Button
            key={option.name}
            type="button"
            size="xs"
            variant={value === option.id ? "default" : "ghost"}
            aria-pressed={value === option.id}
            onPointerEnter={() => setOver(option.id)}
            onFocus={() => setOver(option.id)}
            onBlur={() => setOver(undefined)}
            onClick={() => onPick(option.id)}
          >
            {option.name}
          </Button>
        ))}
      </div>
    </div>
  );
}
