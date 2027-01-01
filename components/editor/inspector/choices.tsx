"use client";

import { Button } from "@/components/ui/button";

/** A row of small buttons with one picked, or none. */
export function Choices<T extends string>({
  label,
  options,
  value,
  none = "None",
  onPick,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T | undefined;
  /** What the button for "nothing picked" says. */
  none?: string;
  onPick: (value: T | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-wrap gap-1">
        {[{ id: undefined, name: none }, ...options].map((option) => (
          <Button
            key={option.name}
            type="button"
            size="xs"
            variant={value === option.id ? "default" : "ghost"}
            aria-pressed={value === option.id}
            onClick={() => onPick(option.id)}
          >
            {option.name}
          </Button>
        ))}
      </div>
    </div>
  );
}
