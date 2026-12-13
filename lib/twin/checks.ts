import "server-only";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { getUpload } from "@/lib/storage/s3";
import { uploadExtension } from "@/lib/storage/upload-key";
import { checkClipFile, findSilences, probeClip, runFacePass } from "./clip-check";
import { faceSimilarity } from "./quality";
import { isTwinClipCheck, TWIN_CHECK_VERSION, TWIN_FACE_MATCH, TWIN_MIN_FACE_RATIO, type TwinClipCheck } from "./types";

/**
 * Twin Video's background checks: each clip added to a character, and the statement the owner
 * records to confirm the clips are them. They run where videos are made (the worker, or the web
 * server in development), one at a time, because the face pass is heavy.
 */

/** A check left running this long was dropped by a restart and is taken again. */
const STALE_MS = 10 * 60 * 1000;
/** How long the statement must run, and how much of it must be speech. */
const MIN_STATEMENT_SECONDS = 3;

const withUploadFile = async <T>(key: string, work: (file: string) => Promise<T>) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "polivid-twin-"));
  try {
    const { bytes } = await getUpload(key);
    const file = path.join(dir, `clip.${uploadExtension(key) || "mp4"}`);
    await writeFile(file, bytes);
    return await work(file);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
};

type StoredCheck = TwinClipCheck & { embedding?: number[] };

const storedCheck = (value: unknown) => (isTwinClipCheck(value) ? (value as StoredCheck) : null);

/** Whether this clip shows the person in the statement. */
const matchesFace = (check: StoredCheck | null, face: readonly number[]) =>
  Boolean(check?.embedding && face.length > 0 && faceSimilarity(check.embedding, face) >= TWIN_FACE_MATCH);

const claimClip = async () => {
  const stale = new Date(Date.now() - STALE_MS);
  const next = await db.characterMedia.findFirst({
    where: {
      kind: "video",
      OR: [{ twinCheckState: "pending" }, { twinCheckState: "running", twinCheckAt: { lt: stale } }],
    },
    orderBy: { createdAt: "asc" },
    select: { id: true, key: true, twinCheckState: true, twinCheckAt: true, character: { select: { twinFace: true, twinVerifiedAt: true } } },
  });
  if (!next) return null;
  const claimed = await db.characterMedia.updateMany({
    where: { id: next.id, twinCheckState: next.twinCheckState, twinCheckAt: next.twinCheckAt },
    data: { twinCheckState: "running", twinCheckAt: new Date() },
  });
  return claimed.count === 1 ? next : null;
};

/** Checks one waiting clip. Returns false when there was none. */
const checkNextClip = async () => {
  const clip = await claimClip();
  if (!clip) return false;
  try {
    const check: StoredCheck = await withUploadFile(clip.key, checkClipFile);
    if (clip.character.twinVerifiedAt) check.matchesOwner = matchesFace(check, clip.character.twinFace);
    await db.characterMedia.update({
      where: { id: clip.id },
      data: { twinCheck: JSON.parse(JSON.stringify(check)), twinCheckState: "done", twinCheckAt: new Date() },
    });
  } catch (error) {
    console.error("Twin clip check failed", { mediaId: clip.id, error });
    await db.characterMedia
      .update({ where: { id: clip.id }, data: { twinCheckState: "failed", twinCheckAt: new Date() } })
      .catch(() => undefined);
  }
  return true;
};

const claimStatement = async () => {
  const stale = new Date(Date.now() - STALE_MS);
  const next = await db.character.findFirst({
    where: {
      twinConsentKey: { not: null },
      OR: [{ twinConsentState: "pending" }, { twinConsentState: "running", twinConsentAt: { lt: stale } }],
    },
    orderBy: { updatedAt: "asc" },
    select: { id: true, twinConsentKey: true, twinConsentState: true, twinConsentAt: true },
  });
  if (!next?.twinConsentKey) return null;
  const claimed = await db.character.updateMany({
    where: { id: next.id, twinConsentState: next.twinConsentState, twinConsentAt: next.twinConsentAt },
    data: { twinConsentState: "running", twinConsentAt: new Date() },
  });
  return claimed.count === 1 ? next : null;
};

/** What the statement shows: one face in nearly every frame, enough speech, and the face itself. */
export const measureStatement = async (file: string) => {
  const probe = await probeClip(file);
  const [face, silences] = await Promise.all([
    runFacePass(file, probe, { fps: 4, embed: 8 }),
    probe.hasAudio ? findSilences(file, probe.durationSec) : Promise.resolve([]),
  ]);
  const frames = face.frames;
  const withFace = frames.filter((frame) => frame.faces > 0).length;
  const crowded = frames.filter((frame) => (frame.others ?? 0) > 0).length;
  const silent = silences.reduce((sum, silence) => sum + silence.end - silence.start, 0);
  return {
    durationSec: probe.durationSec,
    faceRatio: frames.length ? withFace / frames.length : 0,
    crowdedRatio: frames.length ? crowded / frames.length : 0,
    speechSeconds: probe.hasAudio ? Math.max(0, probe.durationSec - silent) : 0,
    embedding: face.embedding,
  };
};

/** Why a statement is turned down, or null when it shows one person, talking, who is in the clips. */
export const statementProblem = (
  statement: Awaited<ReturnType<typeof measureStatement>>,
  clips: readonly (StoredCheck | null)[],
) => {
  if (statement.durationSec < MIN_STATEMENT_SECONDS) return "The recording is too short. Read the whole statement to the camera.";
  if (statement.speechSeconds < MIN_STATEMENT_SECONDS * 0.6) return "We couldn't hear you read the statement. Turn on your microphone and read it aloud.";
  if (statement.faceRatio < TWIN_MIN_FACE_RATIO - 0.1) return "Your face wasn't in view for most of the recording. Look at the camera while you read.";
  if (statement.crowdedRatio > 0.05) return "Someone else was in view. Record the statement on your own.";
  if (!statement.embedding) return "No face could be read in the recording. Try again in better light.";
  const passed = clips.filter((check) => check?.status === "passed");
  if (passed.length === 0) return "Add a clip of yourself that passes the check first.";
  if (!passed.some((check) => matchesFace(check, statement.embedding!))) {
    return "The face in your recording doesn't match the clips on this character. Twin Video is only for clips of yourself.";
  }
  return null;
};

/** Checks one waiting statement against the character's clips. Returns false when there was none. */
const checkNextStatement = async () => {
  const character = await claimStatement();
  if (!character?.twinConsentKey) return false;
  try {
    const statement = await withUploadFile(character.twinConsentKey, measureStatement);
    const media = await db.characterMedia.findMany({ where: { characterId: character.id, kind: "video" }, select: { id: true, twinCheck: true } });
    const checks = media.map((item) => storedCheck(item.twinCheck));
    const problem = statementProblem(statement, checks);
    if (problem) {
      await db.character.update({
        where: { id: character.id },
        data: { twinConsentState: "rejected", twinConsentNote: problem, twinVerifiedAt: null, twinFace: [] },
      });
      return true;
    }
    const face = statement.embedding!;
    await db.$transaction([
      db.character.update({
        where: { id: character.id },
        data: { twinConsentState: "verified", twinConsentNote: null, twinVerifiedAt: new Date(), twinFace: face },
      }),
      ...media.flatMap((item, index) => {
        const check = checks[index];
        if (!check) return [];
        return [db.characterMedia.update({ where: { id: item.id }, data: { twinCheck: JSON.parse(JSON.stringify({ ...check, matchesOwner: matchesFace(check, face) })) } })];
      }),
    ]);
  } catch (error) {
    console.error("Twin statement check failed", { characterId: character.id, error });
    await db.character
      .update({
        where: { id: character.id },
        data: { twinConsentState: "rejected", twinConsentNote: "The recording couldn't be checked. Record it again." },
      })
      .catch(() => undefined);
  }
  return true;
};

let sweeping: Promise<void> | null = null;

/** Runs every waiting clip check and statement check, one at a time. Safe to call often. */
export const runTwinChecks = () => {
  sweeping ??= (async () => {
    try {
      for (let guard = 0; guard < 50; guard += 1) {
        const did = (await checkNextClip()) || (await checkNextStatement());
        if (!did) break;
      }
    } finally {
      sweeping = null;
    }
  })();
  return sweeping;
};

/** Clips checked under an older version of the check are checked again. */
export const recheckOutdatedClips = async (characterId: string) => {
  const media = await db.characterMedia.findMany({ where: { characterId, kind: "video" }, select: { id: true, twinCheck: true, twinCheckState: true } });
  const stale = media.filter((item) => item.twinCheckState === null || (item.twinCheckState === "done" && storedCheck(item.twinCheck)?.version !== TWIN_CHECK_VERSION));
  if (stale.length === 0) return 0;
  await db.characterMedia.updateMany({ where: { id: { in: stale.map((item) => item.id) } }, data: { twinCheckState: "pending" } });
  return stale.length;
};
