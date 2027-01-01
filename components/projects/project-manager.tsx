"use client";

import { Dialog } from "@base-ui/react/dialog";
import { LoaderCircle, Pencil, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { switchProject } from "@/lib/projects/browser";
import { MAX_PROJECT_NAME, MAX_PROJECTS, sameProjectName, type ProjectSummary } from "@/lib/projects/rules";
import { apiErrorMessage } from "@/lib/store/api-errors";
import {
  useCreateProjectMutation,
  useDeleteProjectMutation,
  useGetProjectsQuery,
  useRenameProjectMutation,
} from "@/lib/store/endpoints/projects";

const FIELD =
  "h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const contents = (project: ProjectSummary) => `${plural(project.videos, "video")} · ${plural(project.characters, "character")}`;

const Problem = ({ children }: { children: string | null }) =>
  children ? (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  ) : null;

/** Create, open, rename, and delete projects. */
export function ProjectManager() {
  const missing = useSearchParams().get("missing") === "1";
  const { data, error: loadError } = useGetProjectsQuery();
  const [createProject, creation] = useCreateProjectMutation();
  const [name, setName] = useState("");
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focusNew = () => {
      if (window.location.hash === "#new") input.current?.focus();
    };
    focusNew();
    window.addEventListener("hashchange", focusNew);
    return () => window.removeEventListener("hashchange", focusNew);
  }, []);

  const open = async (id: string) => {
    setOpening(id);
    setOpenError(null);
    if (await switchProject(id, "/dashboard")) return;
    setOpening(null);
    setOpenError("Couldn't open that project. Try again.");
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const created = await createProject(name);
    if (created.error) return;
    setName("");
    await open(created.data.id);
  };

  const full = (data?.projects.length ?? 0) > MAX_PROJECTS;
  const busy = creation.isLoading || opening !== null;

  return (
    <div className="flex flex-col gap-6">
      <Problem>{missing ? "That link is to a project you don't have. It may have been deleted." : null}</Problem>
      <form onSubmit={handleCreate} className="flex flex-col gap-2 rounded-2xl border border-border bg-card p-4">
        <label htmlFor="new" className="text-sm font-medium">
          New project
        </label>
        <div className="flex gap-2">
          <input
            id="new"
            ref={input}
            value={name}
            maxLength={MAX_PROJECT_NAME}
            disabled={busy || full}
            onChange={(event) => setName(event.target.value)}
            placeholder="A client, a brand, a show"
            autoComplete="off"
            className={FIELD}
          />
          <Button type="submit" className="h-11 rounded-xl px-4" disabled={busy || full || !name.trim()}>
            {creation.isLoading ? "Creating…" : "Create"}
          </Button>
        </div>
        {full ? <p className="text-xs text-muted-foreground">You have {MAX_PROJECTS} projects, which is the most you can keep.</p> : null}
        <Problem>{creation.error ? apiErrorMessage(creation.error, "Couldn't create that project.") : null}</Problem>
      </form>

      <Problem>{openError ?? (loadError ? apiErrorMessage(loadError, "Couldn't load your projects.") : null)}</Problem>
      {data ? (
        <ul className="flex flex-col divide-y divide-border rounded-2xl border border-border bg-card">
          {data.projects.map((project) => (
            <ProjectRow
              key={project.id}
              project={project}
              active={project.id === data.active}
              opening={opening === project.id}
              disabled={busy}
              onOpen={() => void open(project.id)}
              onDelete={() => setDeleting(project)}
            />
          ))}
        </ul>
      ) : loadError ? null : (
        <Skeleton className="h-40 rounded-2xl" />
      )}
      {deleting ? (
        <DeleteProjectDialog key={deleting.id} project={deleting} active={deleting.id === data?.active} onClose={() => setDeleting(null)} />
      ) : null}
    </div>
  );
}

function ProjectRow({
  project,
  active,
  opening,
  disabled,
  onOpen,
  onDelete,
}: {
  project: ProjectSummary;
  active: boolean;
  opening: boolean;
  disabled: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const [renameProject, renaming] = useRenameProjectMutation();
  const [draft, setDraft] = useState<string | null>(null);

  const handleRename = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await renameProject({ id: project.id, name: draft ?? "" });
    if (saved.error) return;
    // The open project's name is also in the top bar, which the server renders.
    if (active) window.location.reload();
    else setDraft(null);
  };

  if (draft !== null) {
    return (
      <li className="flex flex-col gap-2 px-4 py-3">
        <form onSubmit={handleRename} className="flex flex-wrap gap-2">
          <input
            autoFocus
            value={draft}
            maxLength={MAX_PROJECT_NAME}
            disabled={renaming.isLoading}
            onChange={(event) => setDraft(event.target.value)}
            aria-label={`New name for ${project.name}`}
            className={FIELD}
          />
          <Button type="submit" className="h-11 rounded-xl px-4" disabled={renaming.isLoading || !draft.trim()}>
            {renaming.isLoading ? "Saving…" : "Save"}
          </Button>
          <Button type="button" variant="ghost" className="h-11 rounded-xl" disabled={renaming.isLoading} onClick={() => setDraft(null)}>
            Cancel
          </Button>
        </form>
        <Problem>{renaming.error ? apiErrorMessage(renaming.error, "Couldn't rename that project.") : null}</Problem>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-primary text-sm font-semibold text-primary-foreground"
      >
        {project.name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 basis-28">
        <p className="truncate text-sm font-medium">{project.name}</p>
        <p className="text-xs text-muted-foreground">{contents(project)}</p>
      </div>
      <div className="flex items-center gap-1">
        {project.main ? null : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              onClick={() => {
                renaming.reset();
                setDraft(project.name);
              }}
              aria-label={`Rename ${project.name}`}
            >
              <Pencil aria-hidden />
            </Button>
            <Button type="button" variant="ghost" size="icon" disabled={disabled} onClick={onDelete} aria-label={`Delete ${project.name}`}>
              <Trash2 aria-hidden />
            </Button>
          </>
        )}
        {active ? (
          <span className="px-3 text-sm text-muted-foreground">Open now</span>
        ) : (
          <Button type="button" variant="outline" disabled={disabled} onClick={onOpen} aria-label={`Open ${project.name}`}>
            {opening ? <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden /> : null}
            <span>Open</span>
          </Button>
        )}
      </div>
    </li>
  );
}

function DeleteProjectDialog({ project, active, onClose }: { project: ProjectSummary; active: boolean; onClose: () => void }) {
  const [deleteProject, { isLoading, error }] = useDeleteProjectMutation();
  const [typed, setTyped] = useState("");
  const matches = sameProjectName(typed, project.name);

  const handleDelete = async (event: FormEvent) => {
    event.preventDefault();
    if (!matches) return;
    const result = await deleteProject(project.id);
    if (result.error) return;
    // The open project is gone, so this tab starts again in the main workspace.
    if (active) window.location.reload();
    else onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(next) => (next || isLoading ? undefined : onClose())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Viewport className="fixed inset-0 z-50 grid place-items-center p-4">
          <Dialog.Popup className="w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-5 shadow-lg outline-none">
            <Dialog.Title className="text-lg font-semibold">Delete {project.name}?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm text-muted-foreground">
              This deletes {plural(project.videos, "video")} and {plural(project.characters, "character")}, with every upload, song,
              preset, edit, and production in the project. Videos still being made are stopped and their credits come back. It
              can&apos;t be undone.
            </Dialog.Description>
            <form onSubmit={handleDelete} className="mt-4 flex flex-col gap-3">
              <label className="flex flex-col gap-1.5 text-sm">
                <span>
                  Type <strong>{project.name}</strong> to confirm
                </span>
                <input
                  autoFocus
                  value={typed}
                  disabled={isLoading}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                  className="h-11 w-full rounded-xl border border-input bg-background px-3 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </label>
              <Problem>{error ? apiErrorMessage(error, "Couldn't delete that project.") : null}</Problem>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" disabled={isLoading} onClick={onClose}>
                  Keep it
                </Button>
                <Button type="submit" variant="destructive" disabled={!matches || isLoading}>
                  {isLoading ? "Deleting…" : "Delete project"}
                </Button>
              </div>
            </form>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
