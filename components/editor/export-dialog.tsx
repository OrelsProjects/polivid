"use client";

import { skipToken } from "@reduxjs/toolkit/query";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DownloadAsMenu } from "@/components/video/download-as-menu";
import { currentExportVideoId } from "@/lib/editor/export-mark";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { useExportEditProjectMutation, useRememberEditExportMutation } from "@/lib/store/endpoints/editor";
import { useGetVideoJobQuery } from "@/lib/store/endpoints/videos";
import {
  useEditorActions,
  useEditorExportVersion,
  useEditorExportVideoId,
  useEditorProjectId,
  useEditorSaveStatus,
  useEditorTitle,
  useEditorVersion,
} from "./editor-provider";

const POLL_MS = 2000;

export function ExportDialog() {
  const projectId = useEditorProjectId();
  const version = useEditorVersion();
  const saveStatus = useEditorSaveStatus();
  const title = useEditorTitle();
  const exportVideoId = useEditorExportVideoId();
  const exportVersion = useEditorExportVersion();
  const { markExported } = useEditorActions();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The edit is unchanged, so the download is the video it was opened from, with no render. */
  const [original, setOriginal] = useState(false);
  const renderedVersion = useRef<number | null>(null);
  const rememberedJob = useRef<string | null>(null);
  const startingExport = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [exportProject, { isLoading: starting }] = useExportEditProjectMutation();
  const [rememberExport] = useRememberEditExportMutation();
  const { data: job } = useGetVideoJobQuery(open && jobId ? jobId : skipToken, { pollingInterval: POLL_MS });

  const running = pending || job?.status === "queued" || job?.status === "running" || job?.status === "paused";
  const finishedId = job?.status === "succeeded" ? jobId : null;
  const readyId = currentExportVideoId(
    { videoId: exportVideoId, version: exportVersion },
    version,
    saveStatus === "saved",
  );
  const downloadId = running ? null : (readyId ?? finishedId);
  const failed = job?.status === "failed";
  /** The last finished export, when it is for an older version of the edit. */
  const previousId = exportVideoId && exportVersion != null && exportVersion !== version ? exportVideoId : null;

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!jobId || job?.status !== "succeeded" || rememberedJob.current === jobId) return;
    rememberedJob.current = jobId;
    const started = renderedVersion.current;
    if (started != null) markExported({ videoId: jobId, version: started });
    let cancel = false;
    const run = async () => {
      try {
        const response = await fetch(`/api/editor/projects/${projectId}`, { cache: "no-store" });
        if (cancel || !response.ok) throw new Error("missing");
        const project = (await response.json()) as { exportVideoId?: unknown; exportVersion?: unknown };
        if (typeof project.exportVideoId === "string" && typeof project.exportVersion === "number") {
          const older = started != null && project.exportVersion < started;
          if (!older && !cancel) markExported({ videoId: project.exportVideoId, version: project.exportVersion });
          if (project.exportVideoId === jobId) return;
        }
      } catch {
        // The explicit remember call below covers a render the server has not marked yet.
      }
      if (cancel || started == null) return;
      try {
        const mark = await rememberExport({ id: projectId, videoId: jobId, version: started }).unwrap();
        if (!cancel) markExported(mark);
      } catch {
        // This session can still download the file that just finished.
      }
    };
    void run();
    return () => {
      cancel = true;
      if (rememberedJob.current === jobId) rememberedJob.current = null;
    };
  }, [job?.status, jobId, markExported, projectId, rememberExport]);

  /** `force` renders even an unchanged edit, instead of handing back the original video. */
  const startRender = async (force = false) => {
    if (startingExport.current) return;
    startingExport.current = true;
    setError(null);
    setPending(true);
    renderedVersion.current = version;
    try {
      const result = await exportProject(force ? { id: projectId, force: true } : projectId).unwrap();
      renderedVersion.current = result.resumed ? null : version;
      setOriginal(result.original);
      setJobId(result.jobId);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't start the export."));
    } finally {
      startingExport.current = false;
      setPending(false);
    }
  };

  const openExport = () => {
    setError(null);
    setOpen(true);
    if (startingExport.current || running || readyId) return;
    startingExport.current = true;
    setPending(true);
    void (async () => {
      try {
        const response = await fetch(`/api/editor/projects/${projectId}`, { cache: "no-store" });
        if (response.ok) {
          const project = (await response.json()) as { exportVideoId?: unknown; exportVersion?: unknown };
          if (
            saveStatus === "saved" &&
            typeof project.exportVideoId === "string" &&
            project.exportVersion === version
          ) {
            markExported({ videoId: project.exportVideoId, version: project.exportVersion });
            return;
          }
        }
        renderedVersion.current = version;
        const result = await exportProject(projectId).unwrap();
        renderedVersion.current = result.resumed ? null : version;
        setOriginal(result.original);
        setJobId(result.jobId);
      } catch (cause) {
        setError(apiErrorMessage(cause, "Couldn't start the export."));
      } finally {
        startingExport.current = false;
        setPending(false);
      }
    })();
  };

  return (
    <>
      <Button type="button" size="sm" className="h-9 gap-1.5 rounded-xl px-4 font-semibold" onClick={openExport} disabled={starting || pending}>
        Export
        <ArrowUpRight className="size-4" aria-hidden />
      </Button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-dialog-title"
            tabIndex={-1}
            className="w-full max-w-md rounded-2xl border border-border bg-popover p-5 text-popover-foreground shadow-lg outline-none"
          >
            <h2 id="export-dialog-title" className="text-lg font-semibold">
              Export MP4
            </h2>
            {error && (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            {!error && running && (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
                {!job ? "Starting the render…" : !job.currentStep ? "Waiting for another video to finish rendering…" : job.currentStep === "finalize" ? "Saving the file…" : `Rendering… ${job.progressPct}%`}
              </p>
            )}
            {(running || failed) && previousId ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5 text-sm">
                <span className="text-muted-foreground">Your last export, from before your latest changes, is ready now.</span>
                <DownloadAsMenu src={`/api/videos/${previousId}/file`} title={title || "edit"} />
              </div>
            ) : null}
            {!running && failed && (
              <p className="mt-3 text-sm text-destructive" role="alert">
                {job?.error ?? "The export failed."}
              </p>
            )}
            {!running && downloadId && (
              <p className="mt-3 text-sm">
                {original && finishedId === downloadId
                  ? "Your edit hasn't changed, so this is the original video. No render needed."
                  : finishedId === downloadId
                    ? "Export finished."
                    : "This edit is already rendered."}{" "}
                <Link
                  href={`/videos/${downloadId}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Open the video
                </Link>
              </p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {!running && downloadId && (
                <Button type="button" variant="outline" size="sm" onClick={() => void startRender(true)} disabled={starting}>
                  {original ? "Render anyway" : "Render again"}
                </Button>
              )}
              {!running && downloadId && <DownloadAsMenu src={`/api/videos/${downloadId}/file`} title={title || "edit"} />}
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
