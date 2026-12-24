"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** What went wrong, short enough to read out or send. Server errors only carry a digest. */
const errorDetail = (error: unknown) => {
  if (!(error instanceof Error)) return String(error);
  const digest = "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return digest ? `Error ${digest}` : `${error.name}: ${error.message}`;
};

/** A signed-in page that crashed. The menu stays, and the page can be opened again without a reload. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <TriangleAlert className="size-5 text-destructive" aria-hidden />
        <h1 className="text-sm font-semibold">This page stopped working</h1>
        <p className="text-sm text-muted-foreground">
          Anything already saved is safe. Try again, and if it keeps happening, send us the line below.
        </p>
        <code className="max-w-full rounded-lg bg-muted px-2.5 py-1.5 text-xs break-words">{errorDetail(error)}</code>
        <Button type="button" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </div>
  );
}
