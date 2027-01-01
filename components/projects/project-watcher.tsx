"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { switchProject } from "@/lib/projects/browser";
import { pathAfterSwitch } from "@/lib/projects/links";

type Project = { id: string; name: string };

const CHANNEL = "polivid-project";

const readOpen = async (): Promise<Project | null> => {
  const response = await fetch("/api/projects/active", { cache: "no-store" }).catch(() => null);
  if (!response?.ok) return null;
  return ((await response.json().catch(() => null)) as { project?: Project } | null)?.project ?? null;
};

/**
 * All tabs share one open project. When another tab switches, or the project is deleted, this tab still shows
 * the old one while anything done here would land in the new one. This says so, and offers both ways out.
 */
export function ProjectWatcher() {
  const loaded = useRef<Project | null>(null);
  const [now, setNow] = useState<{ was: Project; is: Project } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
    const check = async () => {
      const open = await readOpen();
      if (gone || !open) return;
      if (!loaded.current) {
        loaded.current = open;
        // Tells tabs already open, in case this load is the one that switched.
        channel?.postMessage(open.id);
        return;
      }
      const was = loaded.current;
      setNow(was.id === open.id ? null : { was, is: open });
    };
    const handleReturn = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    if (channel) channel.onmessage = () => void check();
    window.addEventListener("focus", handleReturn);
    window.addEventListener("pageshow", handleReturn);
    document.addEventListener("visibilitychange", handleReturn);
    return () => {
      gone = true;
      channel?.close();
      window.removeEventListener("focus", handleReturn);
      window.removeEventListener("pageshow", handleReturn);
      document.removeEventListener("visibilitychange", handleReturn);
    };
  }, []);

  if (!now) return null;
  const go = async (project: Project, path: string) => {
    setBusy(true);
    setFailed(false);
    if (await switchProject(project.id, path)) return;
    setBusy(false);
    setFailed(true);
  };
  return (
    <div
      role="alert"
      className="fixed inset-x-0 bottom-3 z-[60] mx-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-popover px-4 py-2.5 text-sm text-popover-foreground shadow-lg"
    >
      <span>
        {failed ? (
          <>
            <strong>{now.was.name}</strong> can&apos;t be opened. It may have been deleted.
          </>
        ) : (
          <>
            This page is from <strong>{now.was.name}</strong>, but <strong>{now.is.name}</strong> is open now. Anything you
            do here goes to {now.is.name}.
          </>
        )}
      </span>
      <span className="flex gap-2">
        <Button type="button" size="sm" disabled={busy} onClick={() => void go(now.was, window.location.pathname + window.location.search)}>
          Back to {now.was.name}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void go(now.is, pathAfterSwitch(window.location.pathname))}>
          Go to {now.is.name}
        </Button>
      </span>
    </div>
  );
}
