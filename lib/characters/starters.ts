import "server-only";
import { db } from "@/lib/db";
import { publicAppUrl, signAssetToken } from "@/lib/editor/asset-token";
import { deleteUpload, getUpload, putUpload } from "@/lib/storage/s3";
import { uploadExtension, uploadObjectKey } from "@/lib/storage/upload-key";
import { MAX_SAVED_CHARACTERS } from "./constants";
import { inListedOrder, isEligibleStarter, parseStarterIds, starterPictures } from "./starter-rules";
import { getCharacterView, WITH_MEDIA, type CharacterView } from "./store";
import type { StarterSummary } from "./types";

/**
 * Ready-made presenters. The owner makes a character on the Characters page, with a designed
 * voice, and lists its id in STARTER_CHARACTER_IDS. Everyone then sees it as a presenter.
 *
 * Using one copies it: the pictures are copied into the person's own uploads (a character may
 * only point at its owner's files), and the copy speaks with the same designed voice. The voice
 * is never deleted while any character still uses it (see `releaseVoice`), so deleting a copy
 * leaves the presenter and everyone else's copies working.
 */

export class StarterError extends Error {
  constructor(
    readonly code: "not_found" | "limit",
    message: string,
  ) {
    super(message);
  }
}

/** How long a presenter's picture link works. */
const PICTURE_LINK_MS = 24 * 60 * 60 * 1000;

export const starterIds = () => parseStarterIds(process.env.STARTER_CHARACTER_IDS);

const starterRows = async () => {
  const ids = starterIds();
  if (ids.length === 0) return [];
  const rows = await db.character.findMany({ where: { id: { in: ids } }, include: WITH_MEDIA });
  return inListedOrder(rows.filter(isEligibleStarter), ids);
};

/** A signed link to the presenter's picture. It belongs to the owner, so their uploads route can't serve it to others. */
const picturePath = (ownerId: string, key: string) =>
  `/api/editor/assets/${encodeURIComponent(signAssetToken(ownerId, { type: "upload", key }, PICTURE_LINK_MS))}`;

/**
 * The presenters, each with the id of this person's own copy when they already have one.
 * `absolute` links are for a partner's site; the app itself uses paths.
 */
export const listStarters = async (userId: string, options: { absolute?: boolean } = {}): Promise<StarterSummary[]> => {
  const rows = await starterRows();
  if (rows.length === 0) return [];
  const mine = await db.character.findMany({
    where: { userId, providerVoiceId: { in: rows.map((row) => row.providerVoiceId) } },
    orderBy: { createdAt: "asc" },
    select: { id: true, providerVoiceId: true },
  });
  const base = options.absolute ? publicAppUrl() : "";
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    voiceDescription: row.voiceDescription,
    pictureUrl: `${base}${picturePath(row.userId, row.imageKey)}`,
    characterId: mine.find((character) => character.providerVoiceId === row.providerVoiceId)?.id ?? null,
  }));
};

/**
 * Gives the person their own copy of a presenter and returns it. Asking twice returns the same
 * copy. The owner gets the original back.
 */
export const adoptStarter = async (userId: string, starterId: string): Promise<CharacterView> => {
  const source = (await starterRows()).find((row) => row.id === starterId);
  if (!source) throw new StarterError("not_found", "That presenter isn't available any more.");

  const existing = await db.character.findFirst({
    where: { userId, providerVoiceId: source.providerVoiceId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  const already = existing ? await getCharacterView(userId, existing.id) : null;
  if (already) return already;

  const count = await db.character.count({ where: { userId } });
  if (count >= MAX_SAVED_CHARACTERS) {
    throw new StarterError("limit", `You can keep ${MAX_SAVED_CHARACTERS} characters. Delete one to add this presenter.`);
  }

  const copied: { key: string; label: string; lookId: string | null; caption: string | null }[] = [];
  try {
    for (const picture of starterPictures(source)) {
      const file = await getUpload(picture.key);
      const key = uploadObjectKey(userId, uploadExtension(picture.key));
      await putUpload(key, file.bytes, file.contentType);
      copied.push({ ...picture, key });
    }
    const id = await db.$transaction(async (tx) => {
      const character = await tx.character.create({
        data: {
          userId,
          name: source.name,
          imageKey: copied[0].key,
          imagePrompt: source.imagePrompt,
          providerVoiceId: source.providerVoiceId,
          voiceSource: source.voiceSource,
          voiceDescription: source.voiceDescription,
          sampleCount: 0,
          description: source.description,
          personality: source.personality,
          speakingStyle: source.speakingStyle,
          consentAt: source.consentAt,
        },
        select: { id: true },
      });
      const lookIds = new Map<string, string>();
      for (const look of source.looks) {
        const created = await tx.characterLook.create({
          data: { characterId: character.id, name: look.name, wardrobe: look.wardrobe, position: look.position },
          select: { id: true },
        });
        lookIds.set(look.id, created.id);
      }
      await tx.characterMedia.createMany({
        data: copied.map((picture, position) => ({
          characterId: character.id,
          kind: "image",
          key: picture.key,
          label: picture.label,
          lookId: picture.lookId ? (lookIds.get(picture.lookId) ?? null) : null,
          caption: picture.caption,
          position,
        })),
      });
      return character.id;
    });
    const view = await getCharacterView(userId, id);
    if (!view) throw new Error("The copied presenter could not be read back.");
    return view;
  } catch (error) {
    // Nothing points at the copied pictures when the save fails, so they are removed again.
    await Promise.all(copied.map((picture) => deleteUpload(picture.key).catch(() => undefined)));
    throw error;
  }
};
