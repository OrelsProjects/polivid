"use client";

import { Check, ChevronsUpDown, LoaderCircle, Plus, Settings2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { switchProject } from "@/lib/projects/browser";
import { pathAfterSwitch } from "@/lib/projects/links";
import { cn } from "@/lib/utils";

type Project = { id: string; name: string };

const Initial = ({ name, className }: { name: string; className?: string }) => (
  <span
    aria-hidden
    className={cn("grid size-6 shrink-0 place-items-center rounded-md bg-primary text-xs font-semibold text-primary-foreground", className)}
  >
    {name.charAt(0).toUpperCase()}
  </span>
);

/** Shows the open project and switches to another. `menu` lays it out for the small-screen menu. */
export function ProjectSwitcher({ current, projects, menu = false }: { current: Project; projects: Project[]; menu?: boolean }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const open = async (id: string) => {
    if (id === current.id || opening) return;
    setFailed(false);
    setOpening(id);
    if (await switchProject(id, pathAfterSwitch(window.location.pathname))) return;
    setOpening(null);
    setFailed(true);
  };

  const mark = (project: Project) => {
    if (opening === project.id) return <LoaderCircle className="ml-auto size-4 animate-spin" aria-hidden />;
    return project.id === current.id ? <Check className="ml-auto size-4" aria-hidden /> : null;
  };
  const problem = failed ? (
    <p role="alert" className="px-2.5 py-1.5 text-xs text-destructive">
      Couldn&apos;t open that project. Try again.
    </p>
  ) : null;

  if (menu) {
    const row = "flex h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-left font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground";
    return (
      <div role="group" aria-label="Projects" className="mt-1.5 flex flex-col gap-0.5 border-t border-border pt-1.5">
        <p className="px-3 py-1.5 text-xs text-muted-foreground">Projects</p>
        {projects.map((project) => (
          <button
            key={project.id}
            type="button"
            aria-current={project.id === current.id ? "true" : undefined}
            disabled={opening !== null}
            onClick={() => void open(project.id)}
            className={cn(row, "cursor-pointer", project.id === current.id && "text-foreground")}
          >
            <Initial name={project.name} />
            <span className="truncate">{project.name}</span>
            {mark(project)}
          </button>
        ))}
        {problem}
        <Link href="/projects" className={row}>
          <Settings2 className="size-[18px]" strokeWidth={1.75} aria-hidden />
          Manage projects
        </Link>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Project: ${current.name}. Switch project`}
        className="hidden h-[52px] cursor-pointer items-center gap-2 rounded-2xl border border-border bg-card/90 px-3 text-[15px] font-medium text-foreground outline-none backdrop-blur-md hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 sm:flex"
      >
        <Initial name={current.name} />
        <span className="hidden max-w-32 truncate min-[1360px]:inline">{current.name}</span>
        <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={10} className="w-64 p-1.5">
        <p className="px-2.5 py-1.5 text-xs text-muted-foreground">Projects</p>
        {projects.map((project) => (
          <DropdownMenuItem
            key={project.id}
            closeOnClick={project.id === current.id}
            disabled={opening !== null && opening !== project.id}
            onClick={() => void open(project.id)}
            className="gap-2.5 rounded-lg px-2.5 py-2"
          >
            <Initial name={project.name} />
            <span className="truncate">{project.name}</span>
            {project.id === current.id ? <span className="sr-only">(open now)</span> : null}
            {mark(project)}
          </DropdownMenuItem>
        ))}
        {problem}
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/projects#new" />} className="gap-2.5 rounded-lg px-2.5 py-2">
          <Plus className="size-4" aria-hidden />
          New project
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/projects" />} className="gap-2.5 rounded-lg px-2.5 py-2">
          <Settings2 className="size-4" aria-hidden />
          Manage projects
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
