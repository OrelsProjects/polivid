import "server-only";
import { writeVoiceover } from "@/lib/ai/voiceover";
import { getUpload, toDataUrl } from "@/lib/storage/s3";
import { isAudioKey, isImageKey, isOwnedUploadKey, isVideoKey } from "@/lib/storage/upload-key";
import { generationModelBySlug, isTalkingHeadMode } from "./models";
import { generateImage } from "@/lib/images/generate";
import { framePicture } from "./talking-head";
import { talkingHeadMotion, ugcStillPrompt, type StillBrief } from "./talking-head-request";
import { writeStillBrief } from "./ugc-still-brief";
import { OFF_VOICE_ID, modeCanNarrate } from "@/lib/voice/constants";
import { narrationSource, trimToWords, wordsForSeconds } from "./beat-text";
import { writeBeats } from "./beats";
import type { FootageRequest } from "./footage";
import { defaultPromptForMode, isDirectMode, modeAcceptsReferenceImages, videoModeById, type VideoMode } from "./modes";
import { withOnScreenText } from "./on-screen-text";
import { AUTO_PRESET_ID, withVisualStyle, type GenerationPreset } from "./presets";
import { spokenScript } from "./script-markup";
import { suggestPreset } from "./suggest-preset";
import { resolvePreset } from "./style-lock";
import {
  emptyPromptBrief,
  promptShotPrompt,
  promptShotReferences,
  type AttachmentAssignment,
  type PromptBrief,
} from "./shot-plan";
import type { VideoFormat } from "./schema";
import {
  DEFAULT_SKIT_LOOK,
  SKIT_AUTO_LOOK,
  SKIT_OWN_LOOK,
  skitBeats,
  skitCharacterPrompt,
  skitLookOf,
  skitLookPreset,
  skitShotPrompt,
  skitSpeechFor,
  type SkitDrawnLook,
} from "./skit";
import { isDrawnPicture } from "./skit-look";
import { SEEDANCE_STILL_MODEL } from "@/lib/images/models";
import { allSeedanceReady, OWN_LOOK_PROMPT, seedanceReadyKey } from "@/lib/images/seedance-still";
import { isSeedanceModel } from "./seedance-guard";
import { assertSeedanceBytes } from "./seedance-check";

export interface PreparedJob {
  prompt: string;
  beats: string[];
  format: VideoFormat;
  length: number;
  model: string;
  resolution?: string;
  imageDataUrl?: string;
  inputReferences?: Record<string, unknown>[];
  transcript?: string;
  reuseUploadAsFootage?: boolean;
  mediaBytes?: Uint8Array;
  spoken?: string;
  /** One spoken line per clip, already trimmed to that clip's length. */
  spokenBeats?: string[];
  /** One reference list per shot. When set, later shots are not left without their pictures. */
  shotReferences?: Record<string, unknown>[][];
  /** The still a UGC video was filmed from, kept so a resumed job does not pay for another. */
  stillKey?: string;
  /** What each of a UGC still's pictures was taken to be, and the direction it was drawn from. Kept to check a result against. */
  stillBrief?: StillBrief;
}

export const prepareModeJob = async (
  userId: string,
  input: {
    prompt: string;
    format: VideoFormat;
    length: number;
    model: string;
    mode?: string;
    resolution?: string;
    mediaKey?: string;
    referenceKeys?: string[];
    showText?: boolean;
    presetId?: string;
    visualDirection?: string;
    characterId?: string;
    /** Written character profile, added to every shot. */
    characterNote?: string;
    /** How many leading referenceKeys show the character. Older jobs leave it 0: the first picture is the character. */
    characterRefs?: number;
    /** A character clip to send to models that take video. */
    referenceClipKey?: string;
    segments?: number[];
    existingBeats?: string[];
    existingSpoken?: string;
    existingSpokenBeats?: string[];
    vo?: string;
    /** Read the script word for word instead of rewriting it to fit the length. */
    verbatim?: boolean;
    cuts?: { seconds: number; camera: string; images?: number[]; action?: string; samePlace?: boolean }[];
    brief?: PromptBrief;
    attachmentRoles?: AttachmentAssignment[];
    /** A UGC still made on an earlier run of this job. */
    existingStillKey?: string;
    /** A skit's approved plan: each beat's full shot and its sound. */
    skitPlan?: { shot: string; sound: string; hold?: number }[];
    /** A shot added in the editor starts on this picture. */
    startFrameKey?: string;
    /** An earlier skit's drawn character picture, filmed from again so the character looks the same. */
    characterStillKey?: string;
  },
): Promise<PreparedJob> => {
  const mode = input.mode ? videoModeById(input.mode) : null;
  if (mode && isTalkingHeadMode(mode.id)) return prepareTalkingHead(userId, mode.id as "avatar" | "ugc", input);
  if (mode?.id === "skit") return prepareSkit(userId, input);
  await assertSeedancePictures(userId, input, mode);
  const media = input.mediaKey ? await readOwnedMedia(userId, input.mediaKey) : null;
  const rawPrompt = (input.prompt.trim() || (mode ? defaultPromptForMode(mode) : "")).trim();
  const savedBeats = input.existingBeats?.filter((beat) => beat.trim().length > 0) ?? [];
  const split = savedBeats.length === 0 && (input.segments?.length ?? 1) > 1;
  // A direct prompt is sent as typed, so no look is chosen for it and nothing is added to it.
  const direct = isDirectMode(mode?.id);
  const preset =
    savedBeats.length > 0 || direct
      ? null
      : await resolveJobPreset({
          userId,
          prompt: rawPrompt,
          mode: mode?.id,
          engine: mode?.engine === "motion" ? "motion" : "footage",
          presetId: input.presetId,
          visualDirection: input.visualDirection,
        });
  const promptPlanned = mode?.id === "prompt" && (input.cuts?.length ?? 0) > 0;
  const brief = input.brief ?? emptyPromptBrief();
  const referencePlan = promptPlanned
    ? (input.cuts ?? []).map((cut) =>
        promptShotReferences({
          keys: input.referenceKeys ?? [],
          roles: input.attachmentRoles ?? [],
          images: cut.images,
        }),
      )
    : [];
  const content =
    savedBeats.length > 0
      ? rawPrompt
      : mode?.id === "voiceover" && !input.verbatim
        ? await writeVoiceover(rawPrompt, input.length)
        : mode?.id === "voiceover"
          ? // Read word for word: notes in brackets and pause marks are directions, not words.
            spokenScript(rawPrompt) || rawPrompt
          : rawPrompt;
  const actions =
    savedBeats.length > 0
      ? savedBeats
      : promptPlanned
        ? (input.cuts ?? []).map((cut, index) =>
            promptShotPrompt({
              brief,
              camera: cut.camera,
              action: "action" in cut ? cut.action : undefined,
              referenceNote: referencePlan[index]?.note ?? "",
              fallbackAction: content,
              continued: index > 0,
              samePlace: "samePlace" in cut ? cut.samePlace === true : false,
            }),
          )
        : mode?.id === "shorts"
          ? (split ? (input.segments ?? []) : [input.length]).map((_, index) =>
              presenterAction(input.referenceKeys?.length ?? 0, input.characterRefs ?? 0, index > 0),
            )
          : split
            ? await writeBeats({ prompt: content, segments: input.segments ?? [], mode: mode?.id })
            : [content];
  const lockSinger = mode?.id === "lyrics" && (input.referenceKeys?.length ?? 0) > 0;
  const beats =
    savedBeats.length > 0
      ? savedBeats
      : direct
        ? [rawPrompt]
        : actions.map((action) =>
          dressBeat(action, mode?.id, preset, input.visualDirection, input.showText !== false, lockSinger, input.characterNote),
        );
  const prompt =
    beats[0] ??
    (direct
      ? rawPrompt
      : dressBeat(content, mode?.id, preset, input.visualDirection, input.showText !== false, lockSinger, input.characterNote));
  const voiceOn = Boolean(input.characterId && input.characterId !== OFF_VOICE_ID);
  const spokenBeats = await spokenBeatsFor({
    existing: input.existingSpoken,
    existingBeats: input.existingSpokenBeats,
    voiceOn,
    mode: mode?.id,
    vo: input.vo,
    prompt: rawPrompt,
    voiceover: mode?.id === "voiceover" ? content : "",
    actions: (input.cuts ?? []).map((cut) => ("action" in cut && cut.action?.trim()) || cut.camera || rawPrompt),
    seconds: (input.cuts ?? []).map((cut) => cut.seconds),
    length: input.length,
  });
  const spoken = spokenBeats?.filter(Boolean).join(" ") || undefined;
  const base = {
    prompt,
    beats,
    format: input.format,
    length: input.length,
    model: input.model,
    resolution: input.resolution,
    spoken,
    spokenBeats,
  };

  if (promptPlanned) {
    return {
      ...base,
      shotReferences: await loadShotReferences(
        userId,
        referencePlan.map((plan) => plan.keys),
      ),
    };
  }

  if (!mode || mode.id === "prompt" || mode.id === "lyrics" || mode.id === "shorts") {
    return withReferenceClip(userId, input.referenceClipKey, await withReferencePictures(userId, mode, input.referenceKeys, base));
  }

  if (mode.id === "voiceover") return base;

  if (mode.id === "image") {
    if (!media || !isImageKey(input.mediaKey ?? "")) throw new Error("Upload a starting picture.");
    return { ...base, imageDataUrl: media.dataUrl };
  }

  if (mode.id === "music") {
    if (!media || !isAudioKey(input.mediaKey ?? "")) throw new Error("Upload a song.");
    return {
      ...base,
      prompt: `A music video that follows this track. ${prompt}`,
      beats: [`A music video that follows this track. ${prompt}`],
      inputReferences: [audioReference(media)],
    };
  }

  if (mode.id === "av-to-video") {
    if (!media) throw new Error("Upload an audio or video file.");
    return {
      ...base,
      prompt: `Edit this source into a short video. ${prompt}`,
      beats: [`Edit this source into a short video. ${prompt}`],
      inputReferences: [mediaReference(media)],
    };
  }

  return base;
};

/**
 * A talking avatar or UGC video. The script is spoken word for word by the voice, and Avatar 6
 * lip-syncs one picture to it, so there are no beats to write and nothing to cut into clips. The
 * video runs as long as the spoken audio. The avatar's picture is the upload or the character's.
 * A UGC video first makes a still of the character as the direction says, with anything from the
 * direction's pictures (a product, a place, an outfit) in it.
 */
const prepareTalkingHead = async (
  userId: string,
  mode: "avatar" | "ugc",
  input: Parameters<typeof prepareModeJob>[1],
): Promise<PreparedJob> => {
  const script = input.existingSpoken?.trim() || spokenScript(input.prompt.trim()) || input.prompt.trim();
  if (!script) throw new Error("Write the words to say.");
  const motion = talkingHeadMotion(input.visualDirection);
  const base = {
    prompt: motion,
    beats: [motion],
    format: input.format,
    length: input.length,
    model: input.model,
    resolution: input.resolution,
    spoken: script,
    spokenBeats: [script],
  };
  if (mode === "avatar") {
    if (!input.mediaKey || !isImageKey(input.mediaKey)) throw new Error("Upload a photo of the speaker, or pick a character.");
    const media = await readOwnedMedia(userId, input.mediaKey);
    return { ...base, imageDataUrl: await framePicture(media.bytes, media.contentType, input.format) };
  }
  const made = input.existingStillKey ? { imageKey: input.existingStillKey, brief: null } : await makeUgcStill(userId, input);
  const still = await readOwnedMedia(userId, made.imageKey);
  return {
    ...base,
    stillKey: made.imageKey,
    ...(made.brief ? { stillBrief: made.brief } : {}),
    imageDataUrl: await framePicture(still.bytes, still.contentType, input.format),
  };
};

/**
 * The drawn look a skit is filmed in, or null to film the character's pictures as they are. Auto
 * draws a photo in the default look and leaves a character that's already drawn alone.
 */
const skitDrawnLook = async (userId: string, presetId: string | undefined, pictures: readonly string[]) => {
  const look = skitLookOf(presetId) ?? SKIT_AUTO_LOOK;
  if (look === SKIT_OWN_LOOK || pictures.length === 0) return null;
  if (look !== SKIT_AUTO_LOOK) return look;
  const first = await readOwnedMedia(userId, pictures[0]!);
  return (await isDrawnPicture(first.dataUrl)) ? null : DEFAULT_SKIT_LOOK;
};

/**
 * A skit: a shot per beat and the character's voice reading the script word for word over them,
 * one beat per shot. Notes in brackets steer the shots and are never read. In a drawn look, the
 * character is drawn once in that look and every shot is filmed from that one picture, so they look
 * the same in every beat. Otherwise each shot is filmed from the character's own pictures.
 */
const prepareSkit = async (userId: string, input: Parameters<typeof prepareModeJob>[1]): Promise<PreparedJob> => {
  const model = generationModelBySlug(input.model);
  const beats = skitBeats(input.prompt, model?.durations ?? []);
  if (beats.length === 0) throw new Error("Write the words to say.");
  let pictures = input.referenceKeys ?? [];
  let stillKey = input.existingStillKey ?? input.characterStillKey;
  let look: SkitDrawnLook | null = null;
  // Seedance takes a face only from a Seedream still, so on Seedance the character is always drawn
  // by Seedream: in the picked look, or as they are when the skit keeps their own look.
  const seedance = isSeedanceModel(input.model);
  if (stillKey && seedance) stillKey = await seedanceReadyKey(userId, stillKey, input.format);
  if (stillKey) {
    // A retry films from the picture already drawn for this skit, and an added shot from its skit's.
    // The look is still named, so shots planned now are filmed in the style that picture was drawn in.
    look = await skitDrawnLook(userId, input.presetId, pictures);
    pictures = [stillKey];
  } else {
    look = await skitDrawnLook(userId, input.presetId, pictures);
    if (look) {
      const [subjectKey, ...moreSubjectKeys] = pictures;
      ({ imageKey: stillKey } = await generateImage(userId, {
        prompt: skitCharacterPrompt(skitLookPreset(look)),
        format: input.format,
        subjectKey,
        moreSubjectKeys: moreSubjectKeys.slice(0, 3),
        ...(seedance ? { model: SEEDANCE_STILL_MODEL } : {}),
      }));
      pictures = [stillKey];
    } else if (seedance && pictures.length > 0 && !(await allSeedanceReady(userId, pictures))) {
      const [subjectKey, ...moreSubjectKeys] = pictures;
      ({ imageKey: stillKey } = await generateImage(userId, {
        prompt: OWN_LOOK_PROMPT,
        format: input.format,
        subjectKey,
        moreSubjectKeys: moreSubjectKeys.slice(0, 3),
        model: SEEDANCE_STILL_MODEL,
      }));
      pictures = [stillKey];
    }
  }
  const lookPreset = look ? skitLookPreset(look) : null;
  // An approved plan films each beat as the plan wrote it. Without one, each beat films its note.
  const plan = input.skitPlan?.length === beats.length ? input.skitPlan : null;
  const shots =
    input.existingBeats?.filter((beat) => beat.trim()).length === beats.length
      ? input.existingBeats
      : beats.map((beat, index) =>
          skitShotPrompt({
            beat,
            pictures: pictures.length,
            direction: input.visualDirection,
            look: lookPreset,
            planned: plan?.[index] ?? null,
            speech: skitSpeechFor(model),
          }),
        );
  const spokenBeats =
    input.existingSpokenBeats?.filter((beat) => beat.trim()).length === beats.length
      ? input.existingSpokenBeats
      : beats.map((beat) => beat.say);
  return {
    prompt: shots[0]!,
    beats: shots,
    format: input.format,
    length: input.length,
    model: input.model,
    resolution: input.resolution,
    spoken: spokenBeats.join(" "),
    spokenBeats,
    ...(stillKey ? { stillKey } : {}),
    // A shot added in the editor picks up on the frame the timeline ends on.
    ...(input.startFrameKey ? { imageDataUrl: await skitStartFrame(userId, input.startFrameKey, seedance, input.format) } : {}),
    shotReferences: await loadShotReferences(
      userId,
      beats.map(() => pictures),
    ),
  };
};

/**
 * The picture an added shot starts on. It is a frame of the timeline, never a Seedream still, so on
 * Seedance it is redrawn by Seedream first.
 */
const skitStartFrame = async (userId: string, key: string, seedance: boolean, format: VideoFormat) =>
  (await readOwnedMedia(userId, seedance ? await seedanceReadyKey(userId, key, format) : key)).dataUrl;

/**
 * On Seedance, a lifelike face in the picture a clip starts on or in the character's pictures must
 * come from a fresh, unmodified Seedream still. The request was checked when it was made; this checks
 * the bytes that go out.
 */
const assertSeedancePictures = async (userId: string, input: Parameters<typeof prepareModeJob>[1], mode: VideoMode | null) => {
  if (!isSeedanceModel(input.model)) return;
  const characterCount = input.characterId ? Math.max(1, input.characterRefs ?? 0) : 0;
  const keys = [
    ...(mode?.id === "image" && input.mediaKey && isImageKey(input.mediaKey) ? [input.mediaKey] : []),
    ...(input.referenceKeys ?? []).slice(0, characterCount),
  ];
  for (const key of new Set(keys)) {
    await assertSeedanceBytes(userId, key, await readOwnedMedia(userId, key), input.format);
  }
};

const makeUgcStill = async (userId: string, input: Parameters<typeof prepareModeJob>[1]) => {
  const keys = input.referenceKeys ?? [];
  const people = Math.max(1, Math.min(input.characterRefs || 1, keys.length));
  // The prompt names each picture by its place in the list, so the list holds no repeats.
  const own = [...new Set(keys.slice(0, people))];
  const [subjectKey, ...moreSubjectKeys] = own;
  if (!subjectKey) throw new Error("Pick a character with a picture to present the video.");
  // Whatever follows the character's own pictures came with the direction: a place, a thing, an outfit.
  const pictures = [...new Set(keys.slice(people))].filter((key) => isImageKey(key) && !own.includes(key));
  const product =
    input.mediaKey && isImageKey(input.mediaKey) && !pictures.includes(input.mediaKey) && !own.includes(input.mediaKey)
      ? input.mediaKey
      : undefined;
  // With pictures beyond the character's own, a vision model first says what each one is for and
  // rewrites the direction to name them. If that fails, the still is drawn from their order alone.
  const counts = { own: own.length, pictures: pictures.length, hasProduct: Boolean(product) };
  const extras = [...pictures, ...(product ? [product] : [])];
  const brief =
    extras.length > 0
      ? await writeStillBrief(
          await Promise.all([...own, ...extras].map(async (key) => (await readOwnedMedia(userId, key)).dataUrl)),
          counts,
          input.visualDirection ?? "",
        )
      : null;
  const { imageKey } = await generateImage(userId, {
    prompt: ugcStillPrompt({
      characterPictures: own.length,
      pictures: pictures.length,
      hasProduct: Boolean(product),
      direction: input.visualDirection,
      brief,
    }),
    format: input.format,
    subjectKey,
    moreSubjectKeys,
    // Sent in the order the prompt counts them: the character's, the direction's, then the product.
    referenceKeys: extras,
  });
  return { imageKey, brief };
};

const readOwnedMedia = async (userId: string, key: string) => {
  if (!isOwnedUploadKey(userId, key)) throw new Error("That upload is not available.");
  const { bytes, contentType } = await getUpload(key);
  return { bytes, contentType, dataUrl: toDataUrl(bytes, contentType) };
};

const loadShotReferences = async (userId: string, shots: readonly (readonly string[])[]) => {
  const cache = new Map<string, Record<string, unknown>>();
  const loaded: Record<string, unknown>[][] = [];
  for (const keys of shots) {
    const references: Record<string, unknown>[] = [];
    for (const key of keys) {
      let reference = cache.get(key);
      if (!reference) {
        if (!isImageKey(key)) throw new Error("Upload a reference picture.");
        const media = await readOwnedMedia(userId, key);
        reference = { type: "image_url", image_url: { url: media.dataUrl } };
        cache.set(key, reference);
      }
      references.push(reference);
    }
    loaded.push(references);
  }
  return loaded;
};

export const referenceImageDataUrl = async (userId: string, keys: string[] | undefined) => {
  const key = keys?.find((item) => isImageKey(item));
  if (!key) return undefined;
  return (await readOwnedMedia(userId, key)).dataUrl;
};

const audioReference = (media: { dataUrl: string; contentType: string }) => ({
  type: "input_audio",
  input_audio: {
    data: media.dataUrl.replace(/^data:[^;]+;base64,/, ""),
    format: formatFromType(media.contentType),
  },
});

const mediaReference = (media: { dataUrl: string; contentType: string }) => {
  if (media.contentType.startsWith("audio/")) return audioReference(media);
  return { type: "video_url", video_url: { url: media.dataUrl } };
};

const spokenBeatsFor = async (input: {
  existing?: string;
  existingBeats?: string[];
  voiceOn: boolean;
  mode?: string;
  vo?: string;
  prompt: string;
  voiceover: string;
  actions: string[];
  seconds: number[];
  length: number;
}) => {
  const savedBeats = input.existingBeats?.map((beat) => beat.trim()).filter(Boolean) ?? [];
  if (savedBeats.length > 0) return savedBeats;
  const saved = input.existing?.trim() ?? "";
  if (saved) return [saved];
  if (!input.voiceOn || !modeCanNarrate(input.mode)) return undefined;
  const source = narrationSource({
    mode: input.mode,
    vo: input.vo,
    prompt: input.prompt,
    voiceover: input.voiceover,
    actions: input.actions,
  });
  if (!source) return undefined;
  if (input.mode === "lyrics") return [source];
  const seconds = input.seconds.length > 0 ? input.seconds : [input.length];
  const split = await writeBeats({ prompt: source, segments: seconds, mode: "voiceover" });
  const fitted = split.map((beat, index) => trimToWords(beat, wordsForSeconds(seconds[index] ?? input.length)));
  return fitted.some(Boolean) ? fitted : undefined;
};

/**
 * What a Shorts clip films. The script itself is spoken by the character's voice afterwards,
 * so the footage only needs the person talking. The character's picture is always first.
 */
const presenterAction = (pictures: number, characterPictures: number, continued: boolean) => {
  // Older jobs stored no count: their first picture was the character and a second one the background.
  const person = pictures > 0 ? Math.max(1, Math.min(characterPictures || 1, pictures)) : 0;
  const background = pictures > person;
  return [
    continued
      ? "The same presenter keeps talking straight to camera in the same place, picking up where the last shot ended."
      : "A presenter talks straight to camera for a vertical social video: steady eye contact, natural expressions, small hand gestures, mouth moving as they speak.",
    person === 1 ? "The presenter is the person in the first reference picture. Keep the same face, hair, and clothes." : "",
    person > 1
      ? `The presenter is the person shown in the first ${person} reference pictures, from different angles. Keep the same face, hair, and clothes.`
      : "",
    background ? "Behind them is the place in the last reference picture. Keep that background." : "",
  ]
    .filter(Boolean)
    .join(" ");
};

const SINGER_LOCK =
  "The singer is the person in the reference pictures. Keep the same face, hair, and clothes in every shot.";

const withReferencePictures = async (
  userId: string,
  mode: VideoMode | null,
  referenceKeys: string[] | undefined,
  job: PreparedJob,
) => {
  if (!referenceKeys?.length) return job;
  if (mode && !modeAcceptsReferenceImages(mode)) return job;
  const inputReferences = [];
  for (const key of referenceKeys) {
    if (!isImageKey(key)) throw new Error("Upload a reference picture.");
    const reference = await readOwnedMedia(userId, key);
    inputReferences.push({ type: "image_url", image_url: { url: reference.dataUrl } });
  }
  return { ...job, inputReferences };
};

const dressBeat = (
  action: string,
  mode: string | undefined,
  preset: GenerationPreset | null,
  visualDirection: string | undefined,
  showText: boolean,
  lockSinger: boolean,
  characterNote?: string,
) => {
  const singer = mode === "lyrics" && lockSinger ? `\n${SINGER_LOCK}` : "";
  const wrapped =
    mode === "lyrics" ? `A lyrics music video. Sing these lyrics and show them on screen:\n${action}${singer}` : action;
  return withOnScreenText(withVisualStyle(wrapped, preset, visualDirection, characterNote), showText, mode);
};

/**
 * Adds the character's clip as a video reference, only for models that list video as an input.
 * Other models keep just the pictures, so the job never fails because of the clip.
 */
const withReferenceClip = async (userId: string, clipKey: string | undefined, job: PreparedJob) => {
  if (!clipKey || !isVideoKey(clipKey)) return job;
  if (!generationModelBySlug(job.model)?.inputs.includes("video")) return job;
  const clip = await readOwnedMedia(userId, clipKey);
  return { ...job, inputReferences: [...(job.inputReferences ?? []), { type: "video_url", video_url: { url: clip.dataUrl } }] };
};

export const resolveJobPreset = async (input: {
  userId: string;
  prompt: string;
  mode?: string;
  engine: "footage" | "motion";
  presetId?: string;
  visualDirection?: string;
}) => {
  if (input.mode === "captions") return null;
  let preset = await resolvePreset(input.userId, input.presetId);
  if (!preset || preset.id === AUTO_PRESET_ID) {
    const suggested = await suggestPreset(input.prompt, input.engine);
    preset = suggested.preset;
  }
  return preset;
};

const formatFromType = (contentType: string) => {
  if (contentType.includes("wav")) return "wav";
  if (contentType.includes("aac") || contentType.includes("mp4")) return "wav";
  return "mp3";
};

export const footageFromPrepared = (prepared: PreparedJob): FootageRequest => ({
  prompt: prepared.prompt,
  format: prepared.format,
  length: prepared.length,
  model: prepared.model,
  resolution: prepared.resolution,
  imageDataUrl: prepared.imageDataUrl,
  inputReferences: prepared.shotReferences
    ? prepared.shotReferences[0]?.length
      ? prepared.shotReferences[0]
      : undefined
    : prepared.inputReferences,
});
