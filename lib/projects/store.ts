import "server-only";
import { releaseVoice } from "@/lib/characters/store";
import { db } from "@/lib/db";
import { deleteSongDrafts } from "@/lib/music/song-draft";
import { deleteProductionFiles } from "@/lib/production/assets";
import { cancelOpenSteps, updateProduction } from "@/lib/production/store";
import { deleteUpload, hasS3Config, listObjectKeys } from "@/lib/storage/s3";
import { uploadPrefix } from "@/lib/storage/upload-key";
import { cancelVideoJobForUser } from "@/lib/video/jobs";
import { deleteStoredVideoFiles } from "@/lib/video/media-store";
import {
  findWorkspace,
  MAIN_PROJECT,
  MAIN_PROJECT_NAME,
  MAX_PROJECTS,
  parseProjectName,
  projectEmail,
  sameProjectName,
  type ProjectSummary,
  type Workspace,
} from "./rules";

/**
 * Projects are stand-in accounts: a User row whose `ownerId` is the real account. Everything in the app
 * is already kept apart by user id, so acting as the project's id is what keeps its work separate.
 */

export class ProjectError extends Error {
  constructor(
    readonly code: "invalid" | "taken" | "limit" | "not_found" | "busy",
    message: string,
  ) {
    super(message);
  }
}

export const mainWorkspace = (accountId: string): Workspace => ({
  userId: accountId,
  id: MAIN_PROJECT,
  name: MAIN_PROJECT_NAME,
  main: true,
});

const SUMMARY = { id: true, name: true, createdAt: true, _count: { select: { videos: true, characters: true } } } as const;

type SummaryRow = { id: string; name: string | null; createdAt: Date; _count: { videos: number; characters: number } };

const toSummary = (row: SummaryRow, accountId: string): ProjectSummary => {
  const main = row.id === accountId;
  return {
    id: main ? MAIN_PROJECT : row.id,
    name: main ? MAIN_PROJECT_NAME : (row.name ?? "Project"),
    main,
    videos: row._count.videos,
    characters: row._count.characters,
    createdAt: row.createdAt.toISOString(),
  };
};

/** The main workspace first, then the account's projects by name. */
export const listProjects = async (accountId: string): Promise<ProjectSummary[]> => {
  const rows = await db.user.findMany({ where: { OR: [{ id: accountId }, { ownerId: accountId }] }, select: SUMMARY });
  return rows
    .map((row) => toSummary(row, accountId))
    .sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name));
};

/** Ids and names only, for the switcher and for finding a project by name. */
export const listWorkspaces = async (accountId: string): Promise<Workspace[]> => {
  const rows = await db.user.findMany({ where: { ownerId: accountId }, select: { id: true, name: true } });
  return [
    mainWorkspace(accountId),
    ...rows
      .map((row) => ({ userId: row.id, id: row.id, name: row.name ?? "Project", main: false }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  ];
};

/**
 * The workspace an id or a name points at, among this account's own. Null when there is none, so a caller
 * can never reach another account's project, or land in the main workspace by mistake.
 */
export const resolveProject = async (accountId: string, idOrName: string) => findWorkspace(await listWorkspaces(accountId), idOrName);

/** Which of the given workspaces a video, or the job making it, belongs to. Null when it's in none of them. */
export const videoWorkspace = async (all: readonly Workspace[], videoId: string): Promise<Workspace | null> => {
  if (!videoId) return null;
  const where = { id: videoId, userId: { in: all.map((item) => item.userId) } };
  const select = { userId: true } as const;
  const row = (await db.videoJob.findFirst({ where, select })) ?? (await db.video.findFirst({ where, select }));
  return all.find((item) => item.userId === row?.userId) ?? null;
};

/** One of the account's projects by its id. Null for anyone else's. */
export const ownedProject = async (accountId: string, projectId: string): Promise<Workspace | null> => {
  const row = await db.user.findFirst({ where: { id: projectId, ownerId: accountId }, select: { id: true, name: true } });
  return row ? { userId: row.id, id: row.id, name: row.name ?? "Project", main: false } : null;
};

const nameOrThrow = (value: unknown) => {
  const parsed = parseProjectName(value);
  if ("problem" in parsed) throw new ProjectError("invalid", parsed.problem);
  return parsed.name;
};

/** Runs `write` while nobody else can change this account's projects, so names stay unique and the limit holds. */
const withAccountLock = <T>(accountId: string, write: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<T>) =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`projects:${accountId}`}))::text`;
    return write(tx);
  });

export const createProject = async (accountId: string, name: unknown): Promise<ProjectSummary> => {
  const wanted = nameOrThrow(name);
  return withAccountLock(accountId, async (tx) => {
    const owner = await tx.user.findUnique({ where: { id: accountId }, select: { ownerId: true } });
    if (!owner || owner.ownerId) throw new ProjectError("not_found", "That account doesn't exist.");
    const existing = await tx.user.findMany({ where: { ownerId: accountId }, select: { name: true } });
    if (existing.some((row) => sameProjectName(row.name ?? "", wanted))) {
      throw new ProjectError("taken", `You already have a project called ${wanted}.`);
    }
    if (existing.length >= MAX_PROJECTS) {
      throw new ProjectError("limit", `You can keep ${MAX_PROJECTS} projects. Delete one to add another.`);
    }
    const row = await tx.user.create({
      // No credits of its own: a project spends from its owner.
      data: { name: wanted, email: projectEmail(crypto.randomUUID()), ownerId: accountId, bonusCredits: 0 },
      select: SUMMARY,
    });
    return toSummary(row, accountId);
  });
};

export const renameProject = async (accountId: string, projectId: string, name: unknown): Promise<ProjectSummary> => {
  const wanted = nameOrThrow(name);
  return withAccountLock(accountId, async (tx) => {
    const rows = await tx.user.findMany({ where: { ownerId: accountId }, select: { id: true, name: true } });
    if (!rows.some((row) => row.id === projectId)) throw new ProjectError("not_found", "That project doesn't exist.");
    if (rows.some((row) => row.id !== projectId && sameProjectName(row.name ?? "", wanted))) {
      throw new ProjectError("taken", `You already have a project called ${wanted}.`);
    }
    return toSummary(await tx.user.update({ where: { id: projectId }, data: { name: wanted }, select: SUMMARY }), accountId);
  });
};

const OPEN_JOBS = ["queued", "running", "paused"];
/** Work can start while a project is being deleted. Each round stops what it finds, then looks again. */
const DELETE_ROUNDS = 5;
const FILES_AT_ONCE = 8;

/** Stops every video and production, which gives back the credits they were holding. */
const stopOpenWork = async (projectId: string) => {
  const jobs = await db.videoJob.findMany({ where: { userId: projectId, status: { in: OPEN_JOBS } }, select: { id: true } });
  for (const job of jobs) {
    await cancelVideoJobForUser(projectId, job.id).catch((error) => {
      // It finished or moved on meanwhile. The next round sees where it landed.
      console.error("Could not stop a video while deleting its project", { jobId: job.id, error });
    });
  }
  const productions = await db.production.findMany({
    where: { userId: projectId, creditsHeld: { gt: 0 } },
    select: { id: true },
  });
  for (const production of productions) {
    await cancelOpenSteps(production.id);
    await updateProduction(production.id, { status: "canceled", error: "Its project was deleted." });
  }
};

/**
 * Removes the project's row, and with it every record in it, but only when nothing is holding credits.
 * Locking the row first makes new work wait, and then fail, because the project it belongs to is gone.
 */
const removeRow = (accountId: string, projectId: string) =>
  db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${projectId} FOR UPDATE`;
    const [jobs, productions] = await Promise.all([
      tx.videoJob.count({ where: { userId: projectId, status: { in: OPEN_JOBS } } }),
      tx.production.count({ where: { userId: projectId, creditsHeld: { gt: 0 } } }),
    ]);
    if (jobs + productions > 0) return false;
    await tx.user.deleteMany({ where: { id: projectId, ownerId: accountId } });
    return true;
  });

const inBatches = async <T>(items: readonly T[], run: (item: T) => Promise<unknown>) => {
  for (let index = 0; index < items.length; index += FILES_AT_ONCE) {
    await Promise.all(items.slice(index, index + FILES_AT_ONCE).map(run));
  }
};

/** The records are gone by now, so a file that won't delete is logged and left behind, never retried against the person. */
const removeFiles = async (projectId: string, videoIds: readonly string[], voiceIds: readonly string[]) => {
  const attempt = async (what: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      console.error(`Could not delete a project's ${what}`, { projectId, error });
    }
  };
  for (const voiceId of voiceIds) await attempt("voice", () => releaseVoice(voiceId));
  await inBatches(videoIds, (id) => attempt("video files", () => deleteStoredVideoFiles(id)));
  await attempt("songs", () => deleteSongDrafts(projectId));
  await attempt("production files", () => deleteProductionFiles(projectId));
  if (hasS3Config()) {
    await attempt("uploads", async () => {
      await inBatches(await listObjectKeys(uploadPrefix(projectId)), (key) => attempt("upload", () => deleteUpload(key)));
    });
  }
};

/** Deletes a project and everything in it. Credits it was holding go back to the account. It can't be undone. */
export const deleteProject = async (accountId: string, projectId: string) => {
  const project = await ownedProject(accountId, projectId);
  if (!project) throw new ProjectError("not_found", "That project doesn't exist.");

  const videoIds = new Set<string>();
  const voiceIds = new Set<string>();
  const noteFiles = async () => {
    const [videos, jobs, characters] = await Promise.all([
      db.video.findMany({ where: { userId: projectId }, select: { id: true } }),
      db.videoJob.findMany({ where: { userId: projectId }, select: { id: true } }),
      db.character.findMany({ where: { userId: projectId, providerVoiceId: { not: null } }, select: { providerVoiceId: true } }),
    ]);
    for (const row of [...videos, ...jobs]) videoIds.add(row.id);
    for (const row of characters) voiceIds.add(row.providerVoiceId!);
  };

  for (let round = 0; round < DELETE_ROUNDS; round += 1) {
    await noteFiles();
    await stopOpenWork(projectId);
    if (await removeRow(accountId, projectId)) {
      await removeFiles(projectId, [...videoIds], [...voiceIds]);
      return { id: project.id, name: project.name };
    }
  }
  throw new ProjectError("busy", "Something in this project is still running. Try again in a moment.");
};
