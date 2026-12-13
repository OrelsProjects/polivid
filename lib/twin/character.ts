import "server-only";
import { db } from "@/lib/db";
import { clipFitsFormat, type TwinFormat, type TwinTier } from "./base-plan";
import { isTwinClipCheck, isUsableTwinClip, twinStatusFor, type TwinClipCheck } from "./types";

/** A character's clips and Twin Video state, for the owner only. Null when it isn't theirs. */
export const loadTwinCharacter = async (userId: string, characterId: string) => {
  const character = await db.character.findFirst({
    where: { id: characterId, userId },
    select: {
      id: true,
      name: true,
      providerVoiceId: true,
      twinVerifiedAt: true,
      twinConsentState: true,
      twinConsentNote: true,
      media: {
        where: { kind: "video" },
        orderBy: { position: "asc" },
        select: { id: true, key: true, twinCheck: true, twinCheckState: true },
      },
    },
  });
  if (!character) return null;
  const clips = character.media.map((item) => ({
    id: item.id,
    key: item.key,
    checkState: item.twinCheckState,
    check: isTwinClipCheck(item.twinCheck) ? (item.twinCheck as TwinClipCheck) : null,
  }));
  const status = twinStatusFor({
    verifiedAt: character.twinVerifiedAt,
    consentState: character.twinConsentState,
    consentNote: character.twinConsentNote,
    clips,
  });
  const verified = Boolean(character.twinVerifiedAt);
  const usable = clips.filter((clip) => isUsableTwinClip(clip.check, verified)) as (typeof clips[number] & { check: TwinClipCheck })[];
  return { character, clips, usable, status };
};

/** The usable clips that can fill this shape at this tier, or a sentence saying which shapes they can. */
export const clipsForFormat = <T extends { check: TwinClipCheck }>(clips: readonly T[], format: TwinFormat, tier: TwinTier) => {
  const fitting = clips.filter((clip) => clipFitsFormat(clip.check.width, clip.check.height, format, tier));
  if (fitting.length > 0) return { clips: fitting, problem: null };
  const shapes = (["9:16", "1:1", "16:9"] as const).filter((shape) =>
    clips.some((clip) => clipFitsFormat(clip.check.width, clip.check.height, shape, tier)),
  );
  return {
    clips: fitting,
    problem: shapes.length
      ? `Your clips are too small to fill a ${format} video without blurring. Pick ${new Intl.ListFormat("en", { type: "disjunction" }).format(shapes)}, or add a clip filmed that way.`
      : "Your clips are too small for this quality. Pick Low, or add a sharper clip.",
  };
};
