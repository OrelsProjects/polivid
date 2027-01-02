"use client";

import { LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { isBusy } from "@/lib/busy";

const RETRY_AFTER_MS = 4_000;

/** What went wrong, short enough to read out or send. Server errors only carry a digest. */
const errorDetail = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  const digest = "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return digest ? `Error ${digest}` : `${error.name}: ${error.message}`;
};

/** A page that crashed, or that the site was too busy to open. The second kind tries again by itself. */
export function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const busy = isBusy(error);
  useEffect(() => {
    console.error(error);
  }, [error]);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(retry, RETRY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [busy, error, retry]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6 shadow-sm">
        {busy ? (
          <LoaderCircle className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
        ) : (
          <TriangleAlert className="size-5 text-destructive" aria-hidden />
        )}
        <h1 className="text-sm font-semibold">{busy ? "PoliVid is busy" : "This page stopped working"}</h1>
        <p className="text-sm text-muted-foreground">
          {busy
            ? "You haven't been signed out. This page tries again by itself every few seconds."
            : "Anything already saved is safe. Try again, and if it keeps happening, send us the line below."}
        </p>
        {busy ? null : <code className="max-w-full rounded-lg bg-muted px-2.5 py-1.5 text-xs break-words">{errorDetail(error)}</code>}
        <Button type="button" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </div>
  );
}
