"use client";

import { CopyPlus, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { selectEditorDocument } from "@/lib/store/editor-slice";
import { useSaveEditDraftMutation } from "@/lib/store/endpoints/editor";
import { useAppStore } from "@/lib/store/hooks";

const SETTLE_MS = 5000;

/** Keeps the cut on screen as a new edit, then opens it. The edit it came from stays in the list. */
export function SaveDraftButton() {
  const router = useRouter();
  const store = useAppStore();
  const [saveDraft] = useSaveEditDraftMutation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Leaving the page stops the autosave, so the last change to this edit is given time to be saved. */
  const settled = async () => {
    const until = Date.now() + SETTLE_MS;
    while (Date.now() < until) {
      const status = selectEditorDocument(store.getState())?.saveStatus;
      if (status !== "dirty" && status !== "saving") return;
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
  };

  const handleClick = async () => {
    const document = selectEditorDocument(store.getState());
    if (!document || busy) return;
    setBusy(true);
    setError(null);
    try {
      const [id] = await Promise.all([saveDraft({ id: document.projectId, ...document.history.present }).unwrap(), settled()]);
      router.push(`/editor/${id}`);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't save the draft."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        aria-label="Save as new draft"
        title="Keeps this cut as a new draft and opens it. This edit stays as it is."
        onClick={() => void handleClick()}
      >
        {busy ? <Loader2 className="animate-spin" /> : <CopyPlus />}
        <span className="hidden md:inline">{busy ? "Saving…" : "Save as new draft"}</span>
      </Button>
      {error ? (
        <p role="alert" className="absolute top-full right-0 z-50 mt-2 w-max max-w-64 rounded-lg border border-border bg-card px-3 py-2 text-xs text-destructive shadow-lg">
          {error}
        </p>
      ) : null}
    </div>
  );
}
