"use client";

import { ChevronDown, CircleOff, Mic, UserRound } from "lucide-react";
import { useId, useState } from "react";
import { useCharacters } from "@/components/characters/use-characters";
import { PremadeVoiceList } from "@/components/voice/premade-voice-list";
import { premadeVoiceById } from "@/lib/voice/premade";
import { OFF_VOICE_ID, STUDIO_VOICE_ID } from "@/lib/voice/constants";
import { cn } from "@/lib/utils";

/** Which voice speaks in this video: the character's own, or one of the premade ones. */
export function VoicePicker({
  value,
  onChange,
  characterId,
  alwaysSpeaks = false,
  needsCharacter = false,
  disabled = false,
}: {
  /** A premade voice id. Empty is the character's or narrator's own voice. */
  value: string;
  onChange: (id: string) => void;
  characterId: string;
  /** The video always has a voice: with no character, the studio narrator reads it. */
  alwaysSpeaks?: boolean;
  /** Only a saved character can speak in this video, so picking a voice never stands in for one. */
  needsCharacter?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const character = useCharacters().find((item) => item.id === characterId);
  const picked = premadeVoiceById(value);

  const own = character
    ? character.hasVoice
      ? { title: `${character.name}'s own voice`, detail: "The voice saved on this character", icon: <UserRound className="size-4" aria-hidden /> }
      : { title: "No voice yet", detail: `${character.name} has no voice of their own`, icon: <CircleOff className="size-4" aria-hidden /> }
    : (characterId === STUDIO_VOICE_ID && !needsCharacter) || (alwaysSpeaks && characterId === OFF_VOICE_ID)
      ? { title: "Studio narrator", detail: "The built-in narrator", icon: <Mic className="size-4" aria-hidden /> }
      : characterId === OFF_VOICE_ID && !needsCharacter
        ? { title: "No added voice", detail: "Pick a voice to have one speak", icon: <CircleOff className="size-4" aria-hidden /> }
        : { title: "The character's own voice", detail: "The voice saved on the character you pick", icon: <UserRound className="size-4" aria-hidden /> };

  return (
    <div className="mt-4 flex flex-col gap-2">
      <span id={`${id}-label`} className="text-sm font-medium">
        Voice
      </span>
      <button
        type="button"
        id={`${id}-trigger`}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={`${id}-voices`}
        aria-labelledby={`${id}-label ${id}-trigger`}
        onClick={() => setOpen((current) => !current)}
        className="flex h-14 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-background px-2 text-left transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          {picked ? <Mic className="size-4" aria-hidden /> : own.icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{picked ? picked.name : own.title}</span>
          <span className="truncate text-xs text-muted-foreground">{picked ? `${picked.detail} · ${picked.accent}` : own.detail}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <div id={`${id}-voices`}>
          <PremadeVoiceList value={value} onChange={onChange} disabled={disabled} label="Voice for this video" first={own} />
        </div>
      ) : null}
    </div>
  );
}
