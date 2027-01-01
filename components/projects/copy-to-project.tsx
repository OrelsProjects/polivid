"use client";

import { Copy, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { apiErrorMessage } from "@/lib/store/api-errors";
import { useCopyCharacterToProjectMutation, useGetProjectsQuery } from "@/lib/store/endpoints/projects";

/** Copies a character into another project. Hidden until the account has one to copy to. */
export function CopyToProject({ character }: { character: { id: string; name: string } }) {
  const { data } = useGetProjectsQuery();
  const [copy, { isLoading, error }] = useCopyCharacterToProjectMutation();
  const [copiedTo, setCopiedTo] = useState<string | null>(null);
  const others = data?.projects.filter((project) => project.id !== data.active) ?? [];
  if (others.length === 0) return null;

  const handleCopy = async (project: { id: string; name: string }) => {
    setCopiedTo(null);
    const result = await copy({ characterId: character.id, to: project.id });
    if (!result.error) setCopiedTo(project.name);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={isLoading}
          render={<Button type="button" variant="outline" aria-label={`Copy ${character.name} to a project`} />}
        >
          {isLoading ? (
            <LoaderCircle className="animate-spin" data-icon="inline-start" aria-hidden />
          ) : (
            <Copy data-icon="inline-start" aria-hidden />
          )}
          <span>{isLoading ? "Copying…" : "Copy to…"}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56 p-1.5">
          {others.map((project) => (
            <DropdownMenuItem key={project.id} onClick={() => void handleCopy(project)} className="rounded-lg px-2.5 py-2">
              <span className="truncate">{project.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {copiedTo ? (
        <p role="status" className="order-last w-full text-xs text-muted-foreground">
          Copied to {copiedTo}.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="order-last w-full text-xs text-destructive">
          {apiErrorMessage(error, "Couldn't copy that character.")}
        </p>
      ) : null}
    </>
  );
}
