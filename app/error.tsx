"use client";

import { PageError } from "@/components/page-error";

/** For what the signed-in pages' own error page can't catch: their menu, the editor, and the approval pages. */
export default function RootError(props: { error: unknown; retry: () => void }) {
  return (
    <main id="main" className="night flex min-h-svh flex-col justify-center bg-background text-foreground">
      <PageError {...props} />
    </main>
  );
}
