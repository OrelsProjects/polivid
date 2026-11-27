"use client";

import { Check, LoaderCircle, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { useAdoptStarterMutation, useGetStartersQuery } from "@/lib/store/endpoints/characters";

/**
 * Ready-made presenters: a picture and a voice, nothing to set up. Adding one copies it into
 * the person's own characters, where it can be renamed, given more pictures, or deleted.
 * Shows nothing when no presenters are set up.
 */
export function StarterPresenters() {
  const { data: starters } = useGetStartersQuery();
  const [adopt, { isLoading, originalArgs }] = useAdoptStarterMutation();
  const [error, setError] = useState<string | null>(null);
  if (!starters?.length) return null;
  const addingId = isLoading ? originalArgs : null;

  const handleAdd = async (id: string) => {
    setError(null);
    try {
      await adopt(id).unwrap();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Couldn't add that presenter."));
    }
  };

  return (
    <section aria-labelledby="starter-presenters" className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id="starter-presenters" className="text-sm font-semibold">
          Ready-made presenters
        </h2>
        <p className="text-xs text-muted-foreground">Each has a picture and a voice. Add one and use it in a video right away.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {starters.map((starter) => (
          <li key={starter.id} className="flex items-start gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed presenter picture */}
            <img src={starter.pictureUrl} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{starter.name}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">
                  {starter.description ?? starter.voiceDescription ?? "Picture and voice included"}
                </p>
              </div>
              {starter.characterId ? (
                <Link href={`/characters/${starter.characterId}`} className={buttonVariants({ variant: "outline", className: "w-fit" })}>
                  <Check data-icon="inline-start" aria-hidden />
                  In your characters
                </Link>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit"
                  disabled={addingId === starter.id}
                  onClick={() => {
                    void handleAdd(starter.id);
                  }}
                  aria-label={`Add ${starter.name} to your characters`}
                >
                  {addingId === starter.id ? (
                    <>
                      <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden />
                      Adding…
                    </>
                  ) : (
                    <>
                      <Plus data-icon="inline-start" aria-hidden />
                      Add to my characters
                    </>
                  )}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
