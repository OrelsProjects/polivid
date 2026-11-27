import type { Metadata } from "next";
import { ToolGallery } from "@/components/tool-gallery";

export const metadata: Metadata = { title: "More tools" };

export default function ToolsPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">More tools</h1>
        <p className="text-sm text-muted-foreground">
          Everything besides UGC ads, talking avatars and skits. Every tool opens the same form, already set up for that job.
        </p>
      </div>
      <ToolGallery />
    </div>
  );
}
