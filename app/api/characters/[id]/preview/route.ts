import { auth } from "@/auth";
import { sampleLanguage } from "@/lib/voice/languages";
import { resolveCharacterVoice, speakText } from "@/lib/voice/speak";

export const maxDuration = 60;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Sign in to hear a character." }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { language?: unknown } | null;
  const language = sampleLanguage(body?.language);
  try {
    const voice = await resolveCharacterVoice(userId, id);
    if (!voice) return Response.json({ error: "This character has no voice yet." }, { status: 400 });
    const bytes = await speakText({ text: language.line, voiceId: voice.providerVoiceId, cloned: voice.cloned, language: language.code });
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't play that voice.";
    return Response.json({ error: message }, { status: 400 });
  }
}
