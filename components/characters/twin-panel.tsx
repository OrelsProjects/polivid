"use client";

import { CircleCheck, CircleX, LoaderCircle, ScanFace, Square, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CharacterMediaItem } from "@/lib/characters/media";
import type { CharacterSummary } from "@/lib/characters/types";
import { apiErrorMessage } from "@/lib/store/api-errors";
import {
  useCheckTwinClipsMutation,
  useGetCharactersQuery,
  useSubmitTwinStatementMutation,
  useWithdrawTwinStatementMutation,
} from "@/lib/store/endpoints/characters";
import { useUploadFileMutation } from "@/lib/store/endpoints/uploads";
import { clipTime, twinConsentStatement } from "@/lib/twin/types";
import { cn } from "@/lib/utils";

/** The statement is short. This leaves room to read it at an easy pace. */
const MAX_STATEMENT_SECONDS = 20;

const isChecking = (state: string | null | undefined) => state === "pending" || state === "running";

/** One clip's Twin Video check: the score, and what to fix, with the moment it happens. */
export function TwinClipCheck({ item }: { item: CharacterMediaItem }) {
  const [open, setOpen] = useState(false);
  if (item.kind !== "video") return null;
  if (isChecking(item.twinCheckState)) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
        <LoaderCircle className="size-3 animate-spin" aria-hidden />
        Checking for Twin Video…
      </p>
    );
  }
  if (item.twinCheckState === "failed") return <p className="text-xs text-destructive">The Twin Video check couldn&apos;t read this clip.</p>;
  const check = item.twinCheck;
  if (!check) return null;
  const passed = check.status === "passed";
  const notes = [...check.problems, ...check.fixes];
  return (
    <div className={cn("flex flex-col gap-1 rounded-lg px-2 py-1.5 text-xs", passed ? "bg-emerald-500/10" : "bg-destructive/10")}>
      <button
        type="button"
        className="flex items-center gap-1.5 text-left font-medium"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        disabled={notes.length === 0}
      >
        {passed ? <CircleCheck className="size-3.5 text-emerald-600" aria-hidden /> : <CircleX className="size-3.5 text-destructive" aria-hidden />}
        <span className="flex-1">
          Twin {passed ? "ready" : "can't use this"} · {check.score}/100
        </span>
        {passed && check.matchesOwner === false ? <span className="text-destructive">Not you</span> : null}
        {notes.length > 0 ? <span className="text-muted-foreground">{open ? "Hide" : `${notes.length} ${notes.length === 1 ? "note" : "notes"}`}</span> : null}
      </button>
      {open ? (
        <ul className="flex flex-col gap-1 pl-5">
          {check.problems.map((note, index) => (
            <li key={`p${index}`} className="list-disc text-destructive">
              {note.message}
            </li>
          ))}
          {check.fixes.map((note, index) => (
            <li key={`f${index}`} className="list-disc text-muted-foreground">
              {note.message}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Twin Video for this character: where it stands, a button to check older clips, and the one-time
 * statement the owner records on camera so their face can be matched to the clips.
 */
export function TwinPanel({ character }: { character: CharacterSummary }) {
  const clips = character.media.filter((item) => item.kind === "video");
  const checking = clips.some((item) => isChecking(item.twinCheckState)) || isChecking(character.twin?.consentState);
  // Polls the shared character list while a check runs, so the result shows up without a reload.
  useGetCharactersQuery(undefined, { pollingInterval: checking ? 4000 : 0 });
  const [checkClips, { isLoading: queueing }] = useCheckTwinClipsMutation();
  const [submit] = useSubmitTwinStatementMutation();
  const [withdraw, { isLoading: withdrawing }] = useWithdrawTwinStatementMutation();
  const [upload] = useUploadFileMutation();
  const [recording, setRecording] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  const stopCamera = () => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };
  useEffect(() => stopCamera, []);

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const timer = setInterval(() => {
      const seconds = (Date.now() - started) / 1000;
      setElapsed(seconds);
      if (seconds >= MAX_STATEMENT_SECONDS) recorder.current?.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  const unchecked = clips.filter((item) => !item.twinCheckState || item.twinCheckState === "failed");
  const hasPassingClip = clips.some((item) => item.twinCheck?.status === "passed");
  const twin = character.twin;
  const statement = twinConsentStatement(character.name);

  const openCamera = async () => {
    setError(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: true });
      setRecorderOpen(true);
      requestAnimationFrame(() => {
        if (preview.current && stream.current) {
          preview.current.srcObject = stream.current;
          void preview.current.play().catch(() => undefined);
        }
      });
    } catch {
      setError("Allow the camera and microphone to record the statement.");
    }
  };

  const record = () => {
    if (!stream.current) return;
    const type = ["video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? "";
    const chunks: Blob[] = [];
    const next = new MediaRecorder(stream.current, type ? { mimeType: type } : undefined);
    next.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    next.onstop = () => {
      setRecording(false);
      const base = (next.mimeType || type || "video/webm").split(";")[0];
      const file = new File(chunks, `statement.${base === "video/mp4" ? "mp4" : "webm"}`, { type: base });
      stopCamera();
      setRecorderOpen(false);
      void send(file);
    };
    recorder.current = next;
    setElapsed(0);
    setRecording(true);
    next.start(500);
  };

  const send = async (file: File) => {
    setSending(true);
    setError(null);
    try {
      const key = await upload(file).unwrap();
      await submit({ id: character.id, key }).unwrap();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't send the recording. Try again."));
    } finally {
      setSending(false);
    }
  };

  const cancel = () => {
    if (recording) {
      recorder.current!.onstop = () => setRecording(false);
      recorder.current?.stop();
    }
    stopCamera();
    setRecorderOpen(false);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="flex items-center gap-1.5 text-sm font-medium">
            <ScanFace className="size-4" aria-hidden />
            Twin Video
            {twin?.ready ? <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Ready</span> : null}
          </h3>
          <p className="text-xs text-muted-foreground">
            Your own clips say any new script in your voice. Add a clip of yourself: 1080p or sharper, SDR, just you, facing the camera, one take
            with no cuts, pausing between sentences.
          </p>
        </div>
        {unchecked.length > 0 ? (
          <Button type="button" variant="outline" size="sm" disabled={queueing} onClick={() => void checkClips(character.id)}>
            {queueing ? <LoaderCircle className="animate-spin" aria-hidden /> : <ScanFace aria-hidden />}
            <span>{unchecked.length === 1 ? "Check clip" : `Check ${unchecked.length} clips`}</span>
          </Button>
        ) : null}
      </div>

      {twin && !twin.ready && twin.blocker ? <p className="text-sm text-muted-foreground">{twin.blocker}</p> : null}
      {twin?.ready ? (
        <p className="text-sm text-muted-foreground">
          Verified as you. {twin.usableClips} {twin.usableClips === 1 ? "clip" : "clips"}, {Math.round(twin.usableSeconds)} seconds of footage. Pick
          Twin Video on Create.
        </p>
      ) : null}
      {twin?.consentState === "rejected" && twin.consentNote ? (
        <p className="text-sm text-destructive" role="alert">
          {twin.consentNote}
        </p>
      ) : null}
      {isChecking(twin?.consentState) ? (
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
          Matching your statement to your clips…
        </p>
      ) : null}

      {recorderOpen ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3">
          <p className="text-sm">
            Look at the camera and read this aloud:
            <span className="mt-1 block rounded-md bg-background p-2 font-medium">&ldquo;{statement}&rdquo;</span>
          </p>
          <video ref={preview} muted playsInline className="aspect-video w-full max-w-md rounded-lg bg-black object-cover" />
          <div className="flex flex-wrap items-center gap-2">
            {recording ? (
              <Button type="button" onClick={() => recorder.current?.stop()}>
                <Square aria-hidden data-icon="inline-start" />
                Stop · {clipTime(elapsed)}
              </Button>
            ) : (
              <Button type="button" onClick={record}>
                <Video aria-hidden data-icon="inline-start" />
                Start recording
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={cancel}>
              Cancel
            </Button>
          </div>
        </div>
      ) : twin && !twin.verified && hasPassingClip && !isChecking(twin.consentState) ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            One last step: record a short statement on camera. Its face is matched to your clips, so Twin Video only ever uses footage of you.
          </p>
          <Button type="button" className="self-start" disabled={sending} onClick={() => void openCamera()}>
            {sending ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden /> : <Video data-icon="inline-start" aria-hidden />}
            <span>{sending ? "Sending…" : twin.consentState === "rejected" ? "Record again" : "Record the statement"}</span>
          </Button>
        </div>
      ) : null}

      {twin?.verified ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start text-muted-foreground"
          disabled={withdrawing}
          onClick={() => void withdraw(character.id)}
        >
          Withdraw my statement
        </Button>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
