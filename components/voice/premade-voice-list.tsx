"use client";

import { Check, Pause, Play } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { PLAY_EVENT } from "@/components/audio-player";
import { PREMADE_VOICES, premadeVoiceSample } from "@/lib/voice/premade";
import { cn } from "@/lib/utils";

/** The premade voices to pick from, each with a sample to hear first. */
export function PremadeVoiceList({
  value,
  onChange,
  disabled = false,
  label,
  first,
}: {
  /** A premade voice id. Empty picks `first`, or nothing when there is none. */
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  label: string;
  /** A choice above the voices, such as the character's own voice. Its value is empty. */
  first?: { title: string; detail: string; icon: ReactNode };
}) {
  const name = useId();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  // One sound at a time, with every other player in the app.
  useEffect(() => {
    const pause = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== name) audioRef.current?.pause();
    };
    window.addEventListener(PLAY_EVENT, pause);
    return () => window.removeEventListener(PLAY_EVENT, pause);
  }, [name]);

  const handlePlay = (id: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing === id) {
      audio.pause();
      return;
    }
    setFailed(false);
    setPlaying(id);
    window.dispatchEvent(new CustomEvent<string>(PLAY_EVENT, { detail: name }));
    audio.src = premadeVoiceSample(id);
    audio.play().catch((error: unknown) => {
      // Starting another sample, or closing the list, cuts this one off.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPlaying(null);
      setFailed(true);
    });
  };

  const row = (id: string, title: string, detail: string, lead: ReactNode) => (
    <div
      key={id}
      className={cn(
        "relative flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        value === id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
        disabled && "opacity-50",
      )}
    >
      {lead}
      <label className={cn("flex min-w-0 flex-1 items-center gap-2", disabled ? "cursor-not-allowed" : "cursor-pointer")}>
        <input
          type="radio"
          name={name}
          value={id}
          checked={value === id}
          disabled={disabled}
          onChange={() => onChange(id)}
          className="sr-only"
        />
        {/* The whole row picks the voice. The play button sits above this. */}
        <span className="absolute inset-0" aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{title}</span>
          <span className="truncate text-xs text-muted-foreground">{detail}</span>
        </span>
        {value === id ? <Check className="size-4 shrink-0 text-primary" aria-hidden /> : null}
      </label>
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label={label} className="grid gap-2 sm:grid-cols-2">
        {first
          ? row(
              "",
              first.title,
              first.detail,
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">{first.icon}</span>,
            )
          : null}
        {PREMADE_VOICES.map((voice) =>
          row(
            voice.id,
            voice.name,
            `${voice.detail} · ${voice.accent}`,
            <button
              type="button"
              onClick={() => handlePlay(voice.id)}
              aria-label={playing === voice.id ? `Pause ${voice.name}` : `Hear ${voice.name}`}
              className="relative z-10 grid size-9 shrink-0 cursor-pointer place-items-center rounded-full bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {playing === voice.id ? (
                <Pause className="size-4 fill-current" aria-hidden />
              ) : (
                <Play className="ml-px size-4 fill-current" aria-hidden />
              )}
            </button>,
          ),
        )}
      </div>
      {/* A short spoken sample; the voice's name and description are on its row. */}
      <audio ref={audioRef} preload="none" onPause={() => setPlaying(null)} onEnded={() => setPlaying(null)} />
      {failed ? (
        <p className="text-xs text-destructive" role="alert">
          Couldn&apos;t play that sample. Try again.
        </p>
      ) : null}
    </div>
  );
}
