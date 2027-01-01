import { BarChart3, ChevronDown, Clock, Coins, LayoutGrid, Users, Video, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PrimaryModeCards } from "@/components/create/primary-mode-cards";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { VideoCard } from "@/components/video-card";
import { getBalance } from "@/lib/billing/credits";
import { MAIN_PROJECT } from "@/lib/projects/rules";
import { getCurrentUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { listMyVideos } from "@/lib/videos";

export const metadata: Metadata = { title: "Dashboard" };

const PANEL = "rounded-[20px] border border-border bg-surface";

/**
 * Home: the three videos PoliVid makes first, the characters they film, and what you made last.
 * Everything else is one link away, under More tools.
 */
export default function DashboardPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1216px] flex-col gap-10 px-5 pt-8 pb-20 sm:pt-12">
      <section className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tight">What do you want to make?</h1>
          <p className="text-muted-foreground">Pick one. You choose a character, write what they say, and we film it.</p>
        </div>
        <PrimaryModeCards />
      </section>

      <Link href="/characters" className={cn(PANEL, "flex items-center gap-3.5 rounded-2xl p-5 hover:border-input")}>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary">
          <Users className="size-5" strokeWidth={1.75} aria-hidden />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="font-semibold">Characters &amp; voices</span>
          <span className="text-muted-foreground">Save a character once and use it in every video</span>
        </span>
      </Link>

      <section className={cn(PANEL, "flex flex-col gap-3.5 px-4 pt-[18px] pb-6")}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-normal">Continue where you left off</h2>
          <Link href="/videos" className="text-[13px] text-muted-foreground hover:text-foreground">
            View all
          </Link>
        </div>
        <Suspense fallback={<RecentSkeleton />}>
          <RecentVideos />
        </Suspense>
      </section>

      <section className={cn(PANEL, "flex flex-col gap-5 p-5")}>
        <Suspense fallback={<Skeleton className="h-[92px] rounded-[14px]" />}>
          <WorkspaceStats />
        </Suspense>
        <Link
          href="/billing"
          className="inline-flex h-11 items-center gap-2.5 self-start rounded-full border border-input bg-muted px-4 text-[13px] text-neutral-300 hover:text-foreground"
        >
          <BarChart3 className="size-3.5" aria-hidden />
          Show usage &amp; credits
          <ChevronDown className="size-3.5" aria-hidden />
        </Link>
      </section>

      <Link
        href="/tools"
        className="inline-flex h-12 items-center gap-2.5 self-center rounded-full border border-border bg-surface px-5 text-[15px] text-neutral-300 hover:text-foreground"
      >
        <LayoutGrid className="size-4" aria-hidden />
        More tools
      </Link>
    </div>
  );
}

async function WorkspaceStats() {
  const user = await getCurrentUser();
  const [videos, balance] = await Promise.all([listMyVideos(), getBalance(user.id)]);
  const ready = videos.filter((video) => video.status === "ready");
  const minutes = ready.reduce((sum, video) => sum + video.length, 0) / 60;
  const stats: readonly { label: string; value: string; icon: LucideIcon; chip: string }[] = [
    { label: "Videos", value: String(ready.length), icon: Video, chip: "bg-violet-400/15 text-violet-300" },
    {
      label: "Minutes",
      value: Number.isInteger(minutes) ? String(minutes) : minutes.toFixed(1),
      icon: Clock,
      chip: "bg-sky-400/15 text-sky-300",
    },
    {
      label: "Credits left",
      value: balance.total.toLocaleString("en-US"),
      icon: Coins,
      chip: "bg-indigo-400/15 text-indigo-300",
    },
  ];
  const inProject = user.project.id !== MAIN_PROJECT;
  const name = inProject ? user.project.name : (user.name ?? user.email ?? "My workspace");

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex h-[54px] items-center gap-2.5 rounded-xl border border-input bg-muted px-3">
        <span aria-hidden className="grid size-[34px] place-items-center rounded-[9px] bg-primary text-sm font-semibold text-primary-foreground">
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[9px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{inProject ? "Project" : "Workspace"}</span>
          <span className="max-w-40 truncate text-sm font-semibold">{name}</span>
        </span>
      </div>
      <dl className="flex min-w-0 flex-[999_1_520px] flex-wrap overflow-hidden rounded-[14px] border border-border bg-muted">
        {stats.map(({ label, value, icon: Icon, chip }) => (
          <div key={label} className="flex flex-[1_1_150px] flex-col gap-3 border-r border-border p-4 last:border-r-0">
            <dt className="flex items-center justify-between text-[11px] font-medium tracking-[0.06em] text-neutral-400 uppercase">
              {label}
              <span aria-hidden className={cn("grid size-7 place-items-center rounded-lg", chip)}>
                <Icon className="size-3.5" />
              </span>
            </dt>
            <dd className="text-2xl leading-none font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

async function RecentVideos() {
  const videos = await listMyVideos();
  if (videos.length === 0) return <EmptyState />;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {videos.slice(0, 5).map((video) => (
        <VideoCard key={video.id} video={video} />
      ))}
    </div>
  );
}

function RecentSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {[0, 1, 2, 3, 4].map((index) => (
        <Skeleton key={index} className="aspect-[3/4] rounded-2xl" />
      ))}
    </div>
  );
}
