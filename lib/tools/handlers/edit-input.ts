import type { EditChange } from "@/lib/editor/coach-edits";
import type { Timeline } from "@/lib/editor/schema";

export type Row = Record<string, unknown>;

/** One timeline edit, ready to run against the saved timeline. */
export interface EditPlan {
  summary: string;
  edit: (timeline: Timeline) => EditChange;
  /** A new project title, for edit_set_project. */
  title?: string;
}

/** Arguments the agent can fix. */
export class EditInputError extends Error {}

export const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
export const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
export const bool = (value: unknown) => (typeof value === "boolean" ? value : undefined);
export const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined =>
  typeof value === "string" && (values as readonly string[]).includes(value) ? (value as T) : undefined;

export const required = (value: string, message: string) => {
  if (!value) throw new EditInputError(message);
  return value;
};

/** A list of ids. Undefined when none was passed, which most tools read as "all of them". */
export const ids = (value: unknown) => (Array.isArray(value) ? value.map(str).filter(Boolean) : undefined);
export const rows = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((entry): entry is Row => Boolean(entry) && typeof entry === "object") : [];
