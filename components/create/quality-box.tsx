import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Holds the quality and model pickers on the create form. For the primary modes (UGC ad, talking
 * avatar, skit) they are folded away under "Quality and model", showing what is picked: most
 * people never change them, and the form reads as character, script, go. Every other tool shows
 * them open, as before.
 */
export function QualityBox({ folded, picked, children }: { folded: boolean; picked: string; children: ReactNode }) {
  if (!folded) return <div className="mt-4">{children}</div>;
  return (
    <details className="group mt-4 rounded-xl border border-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        Quality and model
        <span className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
          {picked}
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="border-t border-border p-3">{children}</div>
    </details>
  );
}
