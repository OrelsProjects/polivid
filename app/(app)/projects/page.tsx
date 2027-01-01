import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectManager } from "@/components/projects/project-manager";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
        <p className="text-sm text-muted-foreground">
          Each project has its own characters, videos, uploads, songs, and edits. All of them share your credits.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 rounded-2xl" />}>
        <ProjectManager />
      </Suspense>
    </div>
  );
}
