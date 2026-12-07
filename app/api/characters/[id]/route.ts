import { VOICE_CONSENT_ERROR } from "@/lib/voice/constants";
import { auth } from "@/auth";
import { checkExtraImageKeys, readCharacterForm, voiceFiles, voiceNeedsConsent } from "@/lib/characters/form";
import { addCharacterMedia } from "@/lib/characters/library";
import { deleteCharacter, updateCharacter } from "@/lib/characters/store";

export const maxDuration = 60;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to edit a character." }, { status: 401 });
  const { id } = await context.params;
  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "Send the character as form data." }, { status: 400 });
  const parsed = readCharacterForm(form);
  if (voiceNeedsConsent(parsed)) {
    return Response.json({ error: VOICE_CONSENT_ERROR }, { status: 400 });
  }
  try {
    checkExtraImageKeys(userId, parsed.extraImageKeys);
    const files = await voiceFiles(parsed);
    const updated = await updateCharacter(userId, id, { ...parsed, files });
    if (!updated) return Response.json({ error: "That character was not found." }, { status: 404 });
    const character = parsed.extraImageKeys.length
      ? await addCharacterMedia(userId, updated.id, parsed.extraImageKeys.map((key) => ({ key, label: "other" })))
      : updated;
    return Response.json({ character });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't update that character.";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to delete a character." }, { status: 401 });
  const { id } = await context.params;
  const removed = await deleteCharacter(userId, id);
  if (!removed) return Response.json({ error: "That character was not found." }, { status: 404 });
  return Response.json({ ok: true });
}
