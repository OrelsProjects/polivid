import { VOICE_CONSENT_ERROR } from "@/lib/voice/constants";
import { auth } from "@/auth";
import { checkExtraImageKeys, readCharacterForm, voiceFiles, voiceNeedsConsent } from "@/lib/characters/form";
import { addCharacterMedia } from "@/lib/characters/library";
import { createCharacter, listCharacters } from "@/lib/characters/store";

export const maxDuration = 60;

export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to see your characters." }, { status: 401 });
  const characters = await listCharacters(userId);
  return Response.json({ characters });
}

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to save a character." }, { status: 401 });
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "Send the character as form data." }, { status: 400 });
  const parsed = readCharacterForm(form);
  if (voiceNeedsConsent(parsed)) {
    return Response.json({ error: VOICE_CONSENT_ERROR }, { status: 400 });
  }
  try {
    checkExtraImageKeys(userId, parsed.extraImageKeys);
    const files = await voiceFiles(parsed);
    const created = await createCharacter(userId, { ...parsed, files });
    const character = parsed.extraImageKeys.length
      ? await addCharacterMedia(userId, created.id, parsed.extraImageKeys.map((key) => ({ key, label: "other" })))
      : created;
    return Response.json({ character }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't save that character.";
    return Response.json({ error: message }, { status: 400 });
  }
}
