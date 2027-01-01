import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { MAX_SAVED_CHARACTERS } from "@/lib/characters/constants";
import { getCharacterView, WITH_MEDIA, type CharacterView } from "@/lib/characters/store";
import { db } from "@/lib/db";
import { deleteUpload, getUpload, putUpload } from "@/lib/storage/s3";
import { uploadExtension, uploadObjectKey } from "@/lib/storage/upload-key";
import { characterFileKeys, copiedCheckState } from "./copy-plan";
import type { Workspace } from "./rules";
import { ProjectError } from "./store";

/**
 * Copies a character into another workspace of the same account: pictures, clips, looks, profile, voice,
 * and consent. The copy has its own files, so changing or deleting either one leaves the other alone. Both
 * speak with the same voice, which is only deleted once no character uses it (see `releaseVoice`).
 *
 * The caller must have checked that both workspaces belong to the same account.
 */
export const copyCharacter = async (from: Workspace, to: Workspace, characterId: string): Promise<CharacterView> => {
  if (from.userId === to.userId) throw new ProjectError("invalid", `That character is already in ${to.name}.`);
  const source = await db.character.findFirst({ where: { id: characterId, userId: from.userId }, include: WITH_MEDIA });
  if (!source) throw new ProjectError("not_found", `That character isn't in ${from.name}.`);
  const count = await db.character.count({ where: { userId: to.userId } });
  if (count >= MAX_SAVED_CHARACTERS) {
    throw new ProjectError("limit", `${to.name} already has ${MAX_SAVED_CHARACTERS} characters. Delete one there first.`);
  }

  const keys = characterFileKeys(source);
  const copies = new Map<string, string>();
  try {
    for (const key of keys) {
      const file = await getUpload(key);
      const copy = uploadObjectKey(to.userId, uploadExtension(key));
      // Noted before the write, so a write that half worked is cleaned up too.
      copies.set(key, copy);
      await putUpload(copy, file.bytes, file.contentType);
    }
    const copyOf = (key: string) => {
      const copy = copies.get(key);
      if (!copy) throw new Error("A character file was not copied.");
      return copy;
    };
    const provenance = await db.imageProvenance.findMany({ where: { userId: from.userId, key: { in: keys } } });

    const id = await db.$transaction(async (tx) => {
      const character = await tx.character.create({
        data: {
          userId: to.userId,
          name: source.name,
          imageKey: source.imageKey ? copyOf(source.imageKey) : null,
          imagePrompt: source.imagePrompt,
          providerVoiceId: source.providerVoiceId,
          voiceSource: source.voiceSource,
          voiceDescription: source.voiceDescription,
          sampleCount: source.sampleCount,
          description: source.description,
          personality: source.personality,
          speakingStyle: source.speakingStyle,
          consentAt: source.consentAt,
          twinConsentKey: source.twinConsentKey ? copyOf(source.twinConsentKey) : null,
          twinConsentState: copiedCheckState(source.twinConsentState),
          twinConsentNote: source.twinConsentNote,
          twinConsentAt: source.twinConsentAt,
          twinVerifiedAt: source.twinVerifiedAt,
          twinFace: source.twinFace,
        },
        select: { id: true },
      });
      const lookIds = new Map(source.looks.map((look) => [look.id, crypto.randomUUID() as string]));
      const mediaIds = new Map(source.media.map((item) => [item.id, crypto.randomUUID() as string]));
      await tx.characterLook.createMany({
        data: source.looks.map((look) => ({
          id: lookIds.get(look.id)!,
          characterId: character.id,
          name: look.name,
          wardrobe: look.wardrobe,
          position: look.position,
        })),
      });
      await tx.characterMedia.createMany({
        data: source.media.map((item) => ({
          id: mediaIds.get(item.id)!,
          characterId: character.id,
          kind: item.kind,
          key: copyOf(item.key),
          label: item.label,
          lookId: item.lookId ? (lookIds.get(item.lookId) ?? null) : null,
          caption: item.caption,
          durationSec: item.durationSec,
          sourceMediaId: item.sourceMediaId ? (mediaIds.get(item.sourceMediaId) ?? null) : null,
          position: item.position,
          twinCheck: item.twinCheck === null ? Prisma.DbNull : (item.twinCheck as Prisma.InputJsonValue),
          twinCheckState: copiedCheckState(item.twinCheckState),
          twinCheckAt: item.twinCheckAt,
        })),
      });
      // The bytes are the same and so is the day they were made, which is what Seedance's face rule goes by.
      await tx.imageProvenance.createMany({
        data: provenance.map((row) => ({
          key: copyOf(row.key),
          userId: to.userId,
          generator: row.generator,
          sha256: row.sha256,
          prompt: row.prompt,
          createdAt: row.createdAt,
        })),
      });
      return character.id;
    });
    const view = await getCharacterView(to.userId, id);
    if (!view) throw new Error("The copied character could not be read back.");
    return view;
  } catch (error) {
    // Nothing points at the copied files when the save fails, so they are removed again.
    await Promise.all([...copies.values()].map((key) => deleteUpload(key).catch(() => undefined)));
    throw error;
  }
};
