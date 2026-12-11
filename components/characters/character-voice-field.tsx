"use client";

import { MIN_VOICE_DESCRIPTION } from "@/lib/characters/constants";

import { LoaderCircle, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { AudioPlayer } from "@/components/audio-player";
import { PremadeVoiceList } from "@/components/voice/premade-voice-list";
import { VoiceRecorder, type VoiceTake } from "@/components/voice/voice-recorder";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_VOICE_DESCRIPTION, type VoiceMode } from "@/lib/characters/constants";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { useDesignVoicesMutation, type VoicePreview } from "@/lib/store/endpoints/characters";
import { MIN_VOICE_SAMPLE_SECONDS, VOICE_SAMPLE_RATE, voiceSampleFrom } from "@/lib/characters/clip-tools";
import { MAX_VOICE_FILES, MAX_VOICE_REQUEST_BYTES, MAX_VOICE_TOTAL_SECONDS, SAMPLE_PROMPTS } from "@/lib/voice/constants";
import { cn } from "@/lib/utils";

/** A voice recording the person uploaded: an audio file as it was, or the sound of a video. */
export type VoiceUpload = { id: string; name: string; seconds: number; blob: Blob; url: string };

const UPLOAD_ACCEPT =
  "video/mp4,video/quicktime,video/webm,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,audio/x-wav,audio/aac,audio/ogg,audio/webm";

const clock = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export function CharacterVoiceField({
  voiceMode,
  voiceDescription,
  generatedVoiceId,
  premadeVoiceId,
  takes,
  uploads,
  hasExistingVoice,
  recordingsReady = true,
  disabled = false,
  onVoiceMode,
  onVoiceDescription,
  onGeneratedVoiceId,
  onPremadeVoiceId,
  onTakesChange,
  onUploadsChange,
  onDiscardRecordings,
}: {
  voiceMode: VoiceMode;
  voiceDescription: string;
  generatedVoiceId: string;
  premadeVoiceId: string;
  takes: (VoiceTake | null)[];
  uploads: VoiceUpload[];
  hasExistingVoice: boolean;
  recordingsReady?: boolean;
  disabled?: boolean;
  onVoiceMode: (mode: VoiceMode) => void;
  onVoiceDescription: (value: string) => void;
  onGeneratedVoiceId: (id: string) => void;
  onPremadeVoiceId: (id: string) => void;
  onTakesChange: (takes: (VoiceTake | null)[]) => void;
  onUploadsChange: (uploads: VoiceUpload[]) => void;
  onDiscardRecordings?: () => void;
}) {
  const [previews, setPreviews] = useState<VoicePreview[]>([]);
  const [designVoices, { isLoading: busy }] = useDesignVoicesMutation();
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const uploadSeconds = uploads.reduce((sum, item) => sum + item.seconds, 0);
  const uploadBytes = uploads.reduce((sum, item) => sum + item.blob.size, 0);
  const uploadsFull =
    uploads.length >= MAX_VOICE_FILES ||
    MAX_VOICE_TOTAL_SECONDS - uploadSeconds < MIN_VOICE_SAMPLE_SECONDS ||
    MAX_VOICE_REQUEST_BYTES - uploadBytes < MIN_VOICE_SAMPLE_SECONDS * VOICE_SAMPLE_RATE * 2;

  /** Takes the speech out of each picked file in the browser, within the file and length limits. */
  const handleUploadFiles = async (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    if (uploadInput.current) uploadInput.current.value = "";
    if (picked.length === 0 || reading) return;
    setReading(true);
    setError(null);
    const problems: string[] = [];
    let next = uploads;
    for (const file of picked) {
      if (!file.type.startsWith("video/") && !file.type.startsWith("audio/")) {
        problems.push(`${file.name}: pick an MP4 or an audio file.`);
        continue;
      }
      const remaining = MAX_VOICE_TOTAL_SECONDS - next.reduce((sum, item) => sum + item.seconds, 0);
      const roomBytes = MAX_VOICE_REQUEST_BYTES - next.reduce((sum, item) => sum + item.blob.size, 0);
      if (next.length >= MAX_VOICE_FILES || remaining < MIN_VOICE_SAMPLE_SECONDS) {
        problems.push(`${file.name} wasn't added: the limit is ${MAX_VOICE_FILES} files and ${MAX_VOICE_TOTAL_SECONDS / 60} minutes in total.`);
        continue;
      }
      try {
        const { blob, seconds } = await voiceSampleFrom(file, { maxSeconds: remaining, maxBytes: roomBytes });
        next = [...next, { id: crypto.randomUUID(), name: file.name, seconds, blob, url: URL.createObjectURL(blob) }];
        onUploadsChange(next);
      } catch (cause) {
        problems.push(`${file.name}: ${cause instanceof Error ? cause.message : "couldn't read its sound."}`);
      }
    }
    setReading(false);
    if (problems.length > 0) setError(problems.join(" "));
  };

  const removeUpload = (id: string) => {
    const item = uploads.find((upload) => upload.id === id);
    if (item) URL.revokeObjectURL(item.url);
    onUploadsChange(uploads.filter((upload) => upload.id !== id));
  };
  const singCount = SAMPLE_PROMPTS.filter((prompt) => prompt.kind === "sing").length;
  const speakCount = SAMPLE_PROMPTS.length - singCount;

  const handleDesign = async () => {
    if (busy || voiceDescription.trim().length < MIN_VOICE_DESCRIPTION) {
      setError("Describe the voice in a few words.");
      return;
    }
    setError(null);
    try {
      const next = await designVoices(voiceDescription).unwrap();
      if (next.length === 0) {
        setError("Couldn't design that voice.");
        return;
      }
      setPreviews(next);
      onGeneratedVoiceId("");
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't design that voice."));
    }
  };

  const handleTab = (mode: VoiceMode) => {
    onVoiceMode(mode);
    setError(null);
    if (mode !== "designed") {
      setPreviews([]);
      onGeneratedVoiceId("");
    }
  };

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium">Voice</legend>
      <div className="flex gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Voice source">
        {(
          [
            ["premade", "Premade"],
            ["recorded", "Record"],
            ["designed", "Describe"],
            ["uploaded", "Upload"],
            ["none", "None"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={voiceMode === id}
            className={cn(
              "flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-sm sm:px-3",
              voiceMode === id ? "bg-card font-medium shadow-sm" : "text-muted-foreground",
            )}
            disabled={disabled || reading}
            onClick={() => handleTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {voiceMode === "premade" ? (
        <PremadeVoiceList value={premadeVoiceId} onChange={onPremadeVoiceId} disabled={disabled} label="Premade voices" />
      ) : null}
      {voiceMode === "recorded" ? (
        <div className="flex flex-col gap-3">
          {hasExistingVoice ? (
            <p className="text-sm text-muted-foreground">This character already has a recorded voice. Record again to replace it.</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Read {speakCount} lines and sing {singCount} short parts, about a minute and a half in total. The singing is
              what makes songs sound like you.
            </p>
          )}
          {recordingsReady ? (
            <VoiceRecorder
              disabled={disabled}
              takes={takes}
              onTakesChange={onTakesChange}
              onDiscard={onDiscardRecordings}
              notice="Each part is kept on this device as soon as you stop. You can leave and come back."
            />
          ) : (
            <p className="text-sm text-muted-foreground">Loading saved recordings…</p>
          )}
        </div>
      ) : null}
      {voiceMode === "designed" ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium">Describe the voice</span>
            <Textarea
              value={voiceDescription}
              maxLength={MAX_VOICE_DESCRIPTION}
              disabled={disabled || busy}
              onChange={(event) => onVoiceDescription(event.target.value)}
              placeholder="A calm, low American news voice with a dry edge"
              aria-label="Voice description"
              className="min-h-24 rounded-xl"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={disabled || busy || voiceDescription.trim().length < MIN_VOICE_DESCRIPTION}
            onClick={() => {
              void handleDesign();
            }}
          >
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden />
                Designing…
              </>
            ) : previews.length > 0 ? (
              "Hear three more"
            ) : (
              "Hear three voices"
            )}
          </Button>
          {previews.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {previews.map((preview, index) => (
                <li key={preview.generatedVoiceId} className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
                  <AudioPlayer src={`data:audio/mpeg;base64,${preview.audioBase64}`} title={`Voice ${index + 1}`} />
                  <Button
                    type="button"
                    variant={generatedVoiceId === preview.generatedVoiceId ? "default" : "outline"}
                    disabled={disabled}
                    onClick={() => onGeneratedVoiceId(preview.generatedVoiceId)}
                  >
                    {generatedVoiceId === preview.generatedVoiceId ? "Using this voice" : "Use this voice"}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {voiceMode === "uploaded" ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {hasExistingVoice ? "Uploading replaces this character's current voice. " : ""}
            Upload an MP4 or audio file with only them talking, no music. Up to {MAX_VOICE_FILES} files; one to two minutes
            of clear speech in total works best. Audio files are sent as they are; a video&apos;s sound is taken out in your browser.
          </p>
          <input
            ref={uploadInput}
            type="file"
            multiple
            accept={UPLOAD_ACCEPT}
            className="hidden"
            onChange={(event) => {
              void handleUploadFiles(event.target.files);
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled || reading || uploadsFull}
            onClick={() => uploadInput.current?.click()}
          >
            {reading ? (
              <>
                <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden />
                Taking out the sound…
              </>
            ) : (
              <>
                <Upload aria-hidden data-icon="inline-start" />
                {uploads.length > 0 ? "Add another file" : "Upload MP4 or audio"}
              </>
            )}
          </Button>
          {uploads.length > 0 ? (
            <>
              <span className="text-xs text-muted-foreground tabular-nums">
                {clock(uploadSeconds)} of {clock(MAX_VOICE_TOTAL_SECONDS)} · {uploads.length}/{MAX_VOICE_FILES} files
              </span>
              <ul className="flex flex-col gap-2">
                {uploads.map((upload) => (
                  <li key={upload.id} className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3">
                    <div className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm">{upload.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{clock(upload.seconds)}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${upload.name}`}
                        disabled={disabled || reading}
                        onClick={() => removeUpload(upload.id)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                    <AudioPlayer src={upload.url} title={`Voice sample: ${upload.name}`} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {voiceMode === "none" ? (
        <p className="text-sm text-muted-foreground">
          {hasExistingVoice
            ? "Saving without a voice removes the one already on this character."
            : "This character can still be used as a reference picture. Videos will keep their own audio, or the studio narrator."}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
