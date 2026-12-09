import "server-only";
import { generateImage } from "@/lib/images/generate";
import type { ImageModelId } from "@/lib/images/models";
import { pickReferenceKeys } from "./media";
import { getCharacter, mediaView, updateCharacter } from "./store";

const portraitPrompt = (description: string) =>
  `Portrait of one person. ${description.trim()} Head and shoulders, facing the camera, even lighting, photorealistic, no text, no watermark, no logo.`;

/** The same person from the reference pictures: their face, hair and build are kept. */
const redrawPrompt = (description: string) =>
  `Portrait of the person in the subject reference pictures, exactly as they look there: the same face, hair, skin and build. ${description.trim()} Head and shoulders, facing the camera, even lighting, no text, no watermark, no logo.`;

/**
 * A front-facing portrait. With a character, its own pictures guide the face and the portrait
 * becomes its main picture, which is how a character gets a Seedream picture Seedance will film.
 */
export const generateCharacterImage = async (
  userId: string,
  description: string,
  options: {
    model?: ImageModelId;
    referenceKeys?: string[];
    character?: NonNullable<Awaited<ReturnType<typeof getCharacter>>> | null;
  } = {},
) => {
  const character = options.character ?? null;
  const own = character
    ? pickReferenceKeys({ mainKey: character.imageKey, media: character.media.map(mediaView), max: 3 })
    : [];
  const subjects = [...new Set([...own, ...(options.referenceKeys ?? [])])].slice(0, 4);
  const [subjectKey, ...moreSubjectKeys] = subjects;
  const made = await generateImage(userId, {
    prompt: subjectKey ? redrawPrompt(description) : portraitPrompt(description),
    format: "1:1",
    model: options.model,
    ...(subjectKey ? { subjectKey, moreSubjectKeys } : {}),
  });
  if (!character) return made;
  const updated = await updateCharacter(userId, character.id, { imageKey: made.imageKey, keepVoice: true });
  return { ...made, characterId: character.id, mainPicture: true, seedanceReady: updated?.seedanceReady ?? false };
};
