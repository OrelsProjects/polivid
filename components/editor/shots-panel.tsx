"use client";

import { Clapperboard, Loader2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { useFilmEditShotsMutation, usePlanEditShotsMutation, type AddedShotsPlan } from "@/lib/store/endpoints/editor";
import { useGetVideoJobQuery } from "@/lib/store/endpoints/videos";
import { GENERATION_MODELS } from "@/lib/video/models";
import { useEditorProjectId } from "./editor-provider";

const POLL_MS = 3000;
const PLACEHOLDER = [
  "[Orel sets the pages down, grabs a scroll and flicks it open]",
  "The longer the post, the better.",
].join("\n");

/** Shots being filmed for this edit, kept across reloads so their progress still shows. */
const jobsKey = (projectId: string) => `polivid:edit-shots:${projectId}`;
const JOBS_CHANGED = "polivid:edit-shots";
const NO_JOBS = "[]";

const subscribeJobs = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(JOBS_CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(JOBS_CHANGED, onChange);
  };
};

const parseJobs = (stored: string): string[] => {
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string").slice(-5) : [];
  } catch {
    return [];
  }
};

const useShotJobs = (projectId: string) => {
  const stored = useSyncExternalStore(
    subscribeJobs,
    () => (projectId ? localStorage.getItem(jobsKey(projectId)) ?? NO_JOBS : NO_JOBS),
    () => NO_JOBS,
  );
  const jobs = useMemo(() => parseJobs(stored), [stored]);
  const remember = (jobId: string) => {
    if (!projectId) return;
    localStorage.setItem(jobsKey(projectId), JSON.stringify([...jobs.filter((id) => id !== jobId), jobId].slice(-5)));
    window.dispatchEvent(new Event(JOBS_CHANGED));
  };
  return { jobs, remember };
};

/**
 * New shots at the end of the edit. They start on the frame the timeline ends on, with the same
 * character, and land at the end of the main track when they're filmed.
 */
export function ShotsPanel() {
  const projectId = useEditorProjectId();
  const [script, setScript] = useState("");
  const [modelId, setModelId] = useState("");
  const [plan, setPlan] = useState<AddedShotsPlan | null>(null);
  const [plannedFor, setPlannedFor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { jobs, remember } = useShotJobs(projectId);
  const [planShots, { isLoading: planning }] = usePlanEditShotsMutation();
  const [filmShots, { isLoading: filming }] = useFilmEditShotsMutation();

  const asked = `${script.trim()}\n${modelId}`;
  const current = plan && plannedFor === asked ? plan : null;

  const onPlan = async () => {
    if (!projectId || script.trim().length < 3) return;
    setError(null);
    try {
      const planned = await planShots({ id: projectId, script: script.trim(), ...(modelId ? { model: modelId } : {}) }).unwrap();
      setPlan(planned);
      setPlannedFor(asked);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't plan the shots."));
    }
  };

  const onFilm = async () => {
    if (!projectId || !current) return;
    setError(null);
    try {
      const { jobId } = await filmShots({
        id: projectId,
        script: script.trim(),
        model: current.modelId,
        ...(current.kind === "skit"
          ? { plan: current.shots.map((shot) => ({ shot: shot.shot, seconds: shot.seconds, sound: shot.sound, soundAt: shot.soundAt, hold: shot.hold })) }
          : {}),
      }).unwrap();
      remember(jobId);
      setPlan(null);
      setScript("");
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't film the shots."));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Carry the video on. New shots start on the last frame of the timeline, with the same character, and are added to the end when they&apos;re filmed.
      </p>
      <label className="flex flex-col gap-1.5 text-xs font-medium">
        What happens next
        <Textarea
          value={script}
          onChange={(event) => setScript(event.target.value)}
          placeholder={PLACEHOLDER}
          rows={5}
          className="text-sm"
        />
        <span className="font-normal text-muted-foreground">
          [What they do] in brackets, then the line they say. One beat per shot. Leave out the line for a shot with no words.
        </span>
      </label>
      <label className="flex items-center justify-between gap-2 text-xs font-medium">
        Model
        <select
          value={modelId}
          onChange={(event) => setModelId(event.target.value)}
          className="h-8 max-w-[60%] rounded-lg border border-input bg-transparent px-2 text-xs"
        >
          <option value="">Same as the video</option>
          {GENERATION_MODELS.map((model) => (
            <option key={model.id} value={model.id}>
              {model.name}
            </option>
          ))}
        </select>
      </label>
      <Button type="button" variant={current ? "outline" : "default"} onClick={() => void onPlan()} disabled={planning || !projectId || script.trim().length < 3}>
        {planning ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <Clapperboard data-icon="inline-start" />}
        {planning ? "Planning…" : current ? "Plan it again" : "Plan it"}
      </Button>

      {current ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {current.shots.length} {current.shots.length === 1 ? "shot" : "shots"} · about {current.seconds}s
          </h3>
          <ol className="flex flex-col gap-2">
            {current.shots.map((shot, index) => (
              <li key={index} className="flex flex-col gap-1 rounded-xl border border-border p-3 text-xs">
                <span className="font-medium">
                  {index + 1} · ~{shot.seconds}s{shot.say ? ` · "${shot.say}"` : ""}
                </span>
                <span className="line-clamp-4 whitespace-pre-line text-muted-foreground">{shot.shot}</span>
              </li>
            ))}
          </ol>
          <Button type="button" onClick={() => void onFilm()} disabled={filming}>
            {filming ? "Starting…" : `Film it · ${current.credits} credits`}
          </Button>
        </section>
      ) : null}

      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {jobs.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Filming</h3>
          {[...jobs].reverse().map((jobId) => (
            <ShotJob key={jobId} jobId={jobId} />
          ))}
        </section>
      ) : null}
    </div>
  );
}

/** One batch of shots being filmed, until it's added to the timeline or fails. */
function ShotJob({ jobId }: { jobId: string }) {
  const [pollMs, setPollMs] = useState(POLL_MS);
  const { data: job } = useGetVideoJobQuery(jobId, { pollingInterval: pollMs });
  const done = job?.status === "succeeded";
  const failed = job?.status === "failed" || job?.status === "canceled";
  // A finished or failed job won't change again, so it stops being asked about.
  if ((done || failed) && pollMs !== 0) setPollMs(0);
  if (!job) return null;
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border p-3 text-xs">
      <span className="line-clamp-2 font-medium">{job.prompt}</span>
      <span className={failed ? "text-destructive" : "text-muted-foreground"}>
        {done
          ? "Added to the end of the timeline."
          : failed
            ? job.error || "Filming failed."
            : job.clipIndex && job.clipTotal > 1
              ? `Filming shot ${job.clipIndex} of ${job.clipTotal} · ${job.progressPct}%`
              : `Filming · ${job.progressPct}%`}
      </span>
      {failed || job.status === "paused" ? (
        <Link href={`/videos/${jobId}`} className="text-primary underline-offset-2 hover:underline">
          Open it
        </Link>
      ) : null}
    </div>
  );
}
