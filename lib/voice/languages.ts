/**
 * Spoken languages. ElevenLabs' multilingual v2 model, the default, covers 29 languages but not
 * Hebrew; eleven_v3 covers Hebrew. Speech in a language v2 doesn't cover goes to v3 instead.
 */

export const DEFAULT_SPEECH_MODEL = "eleven_multilingual_v2";
export const WIDE_SPEECH_MODEL = "eleven_v3";

/** The languages eleven_multilingual_v2 speaks, as ElevenLabs lists them (ISO 639-1, plus fil). */
const MULTILINGUAL_V2 = new Set([
  "en", "ja", "zh", "de", "hi", "fr", "ko", "pt", "it", "es", "id", "nl", "tr", "fil", "pl",
  "sv", "bg", "ro", "ar", "cs", "el", "fi", "hr", "ms", "sk", "da", "ta", "uk", "ru",
]);

/** Languages a character's sample can be played in, each with the line it reads. */
export const SAMPLE_LANGUAGES = [
  { code: "en", name: "English", line: "This is your voice on a video. It will read the script the same way." },
  { code: "he", name: "עברית", line: "זה הקול שלך בסרטון. כך הוא יקריא את התסריט." },
  { code: "es", name: "Español", line: "Esta es tu voz en un video. Así leerá el guion." },
  { code: "fr", name: "Français", line: "Voici ta voix dans une vidéo. Elle lira le script de la même façon." },
  { code: "de", name: "Deutsch", line: "Das ist deine Stimme in einem Video. So liest sie das Skript vor." },
  { code: "it", name: "Italiano", line: "Questa è la tua voce in un video. Leggerà il copione così." },
  { code: "pt", name: "Português", line: "Esta é a sua voz em um vídeo. Ela vai ler o roteiro do mesmo jeito." },
  { code: "ar", name: "العربية", line: "هذا صوتك في الفيديو. سيقرأ النص بنفس الطريقة." },
  { code: "ru", name: "Русский", line: "Это твой голос в видео. Так он прочитает сценарий." },
  { code: "hi", name: "हिन्दी", line: "यह वीडियो में आपकी आवाज़ है। यह स्क्रिप्ट को इसी तरह पढ़ेगी।" },
  { code: "ja", name: "日本語", line: "これは動画でのあなたの声です。台本もこのように読み上げます。" },
  { code: "zh", name: "中文", line: "这是你在视频中的声音。它会这样朗读脚本。" },
] as const;

export type SampleLanguage = (typeof SAMPLE_LANGUAGES)[number]["code"];

export const sampleLanguage = (code: unknown) => SAMPLE_LANGUAGES.find((language) => language.code === code) ?? SAMPLE_LANGUAGES[0];

/** The language a text is plainly written in, when its script tells. Only languages v2 can't speak are told apart. */
export const detectSpeechLanguage = (text: string): string | null => (/[֐-׿]/.test(text) ? "he" : null);

/**
 * The models to try for this text, best first, and the language to name to the model. A language
 * v2 can't speak goes to v3 with its language named; anything else stays on the model asked for.
 */
export const speechPlan = (text: string, requestedModel?: string, language?: string | null) => {
  const code = (language?.trim().toLowerCase() || detectSpeechLanguage(text)) ?? null;
  if (code && !MULTILINGUAL_V2.has(code)) {
    return { models: [WIDE_SPEECH_MODEL, DEFAULT_SPEECH_MODEL], languageCode: code };
  }
  return { models: [...new Set([requestedModel || DEFAULT_SPEECH_MODEL, DEFAULT_SPEECH_MODEL, "eleven_turbo_v2_5"])], languageCode: null };
};
