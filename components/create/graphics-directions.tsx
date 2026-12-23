import { useId } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { MAX_VISUAL_DIRECTION } from "@/lib/video/presets";

/** Each one adds its sentence to the directions, and takes it out again. */
const IDEAS: { label: string; text: string }[] = [
  { label: "Slam words", text: "Words slam in hard." },
  { label: "Wavy words", text: "Words bob like a wave." },
  { label: "Slide in", text: "Everything slides in from the left." },
  { label: "Spin icons", text: "Icons spin in and keep turning." },
  { label: "Shake on numbers", text: "The screen shakes when a number lands." },
  { label: "Confetti ending", text: "Confetti on the last line." },
  { label: "Circle transitions", text: "Every scene opens in a circle." },
  { label: "Slow and calm", text: "Slow and calm, with few scenes and soft movement." },
  { label: "Fast cuts", text: "Fast, with a new scene for every short line." },
];

/** How the person wants a motion-graphics video to look and move, for the whole video. */
export function GraphicsDirections({ value, onChange, disabled, bracketNotes }: { value: string; onChange: (value: string) => void; disabled?: boolean; bracketNotes: boolean }) {
  const id = useId();
  const toggle = (text: string) => {
    const next = value.includes(text)
      ? value.replace(text, "").replace(/ {2,}/g, " ").trim()
      : [value.trim(), text].filter(Boolean).join(" ");
    if (next.length <= MAX_VISUAL_DIRECTION) onChange(next);
  };
  return (
    <div className="mt-4 border-t border-border pt-3">
      <label htmlFor={id} className="text-sm font-medium">
        Directions
        <span className="ml-1.5 font-normal text-muted-foreground">Optional</span>
      </label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.slice(0, MAX_VISUAL_DIRECTION))}
        disabled={disabled}
        rows={3}
        maxLength={MAX_VISUAL_DIRECTION}
        placeholder="Dark green background with orange highlights. Words slam in, icons drop from the top, and confetti on the last line."
        className="mt-2 min-h-20 resize-none rounded-xl bg-background"
      />
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Animation ideas">
        {IDEAS.map((idea) => {
          const on = value.includes(idea.text);
          return (
            <button
              key={idea.label}
              type="button"
              aria-pressed={on}
              disabled={disabled || (!on && value.trim().length + idea.text.length + 1 > MAX_VISUAL_DIRECTION)}
              onClick={() => toggle(idea.text)}
              className={cn(
                "cursor-pointer rounded-full border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                on ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {idea.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Animations, colors, pace and transitions for the whole video. {bracketNotes ? "For one moment, put it in brackets in the script: [confetti]." : "For one moment, name the words it goes with."}</p>
    </div>
  );
}
