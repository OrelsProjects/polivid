import { LayoutGrid } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PrimaryModeCards } from "@/components/create/primary-mode-cards";
import { StartingPointBar } from "@/components/create/starting-point-bar";
import { Generator } from "@/components/generator";
import { Skeleton } from "@/components/ui/skeleton";
import { hasOpenRouterKey, MODEL } from "@/lib/ai/openrouter";
import { availableGenerationModelIds } from "@/lib/video/available-models";
import { generationModelIdForSlug } from "@/lib/video/models";

export const metadata: Metadata = { title: "Create" };

/**
 * What a link can carry into the plain form: a retry, a showcase idea, a prompt saved across
 * sign-in. Such a link still opens that form, so nothing typed or linked is lost.
 */
const CARRIED = ["prompt", "format", "length", "model", "tier", "style", "start", "input"] as const;

export default function CreatePage({ searchParams }: PageProps<"/create">) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-8">
      <Suspense fallback={<Skeleton className="h-[420px] rounded-2xl" />}>
        <CreateStart searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CreateStart({ searchParams }: Pick<PageProps<"/create">, "searchParams">) {
  const params = await searchParams;
  if (!CARRIED.some((key) => params[key] !== undefined)) return <Chooser />;

  await connection();
  return (
    <>
      <StartingPointBar current={null} />
      <Generator
        demo={!hasOpenRouterKey()}
        defaultModel={generationModelIdForSlug(MODEL)}
        models={availableGenerationModelIds()}
      />
    </>
  );
}

/** The front door: pick one of the three videos PoliVid makes first. Everything else is one link away. */
function Chooser() {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">What do you want to make?</h1>
        <p className="text-sm text-muted-foreground">
          Pick one. You choose a character, write what they say, and we film it.
        </p>
      </div>
      <PrimaryModeCards />
      <Link
        href="/tools"
        className="flex w-fit items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground hover:border-input hover:text-foreground"
      >
        <LayoutGrid className="size-4" aria-hidden />
        More tools
      </Link>
    </>
  );
}
