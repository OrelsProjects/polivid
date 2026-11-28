/**
 * What a talking-head model (HeyGen Avatar 6 on OpenRouter) is sent, and the words that direct it.
 * Nothing here touches the network, so the request shape can be tested.
 */

import type { VideoFormat } from "./schema";

/** HeyGen reads at most this much of the motion direction. */
export const MOTION_PROMPT_LIMIT = 1200;

/**
 * OpenRouter rejects fields a model does not list, so the talking-head body carries only these:
 * no duration (the speech sets the length), no aspect ratio (the picture sets the shape),
 * no first frame, and no audio switch. The picture and the voice both go in input_references.
 */
export const talkingHeadBody = (input: {
  model: string;
  prompt: string;
  resolution?: string;
  imageUrl: string;
  audioUrl: string;
}) => ({
  model: input.model,
  prompt: input.prompt.trim().slice(0, MOTION_PROMPT_LIMIT),
  ...(input.resolution ? { resolution: input.resolution } : {}),
  input_references: [
    { type: "image_url", image_url: { url: input.imageUrl } },
    { type: "audio_url", audio_url: { url: input.audioUrl } },
  ],
});

/**
 * What a talking head is told about how it moves. Only what the person wrote: no added props,
 * gestures, or style. Avatar 6 needs some prompt, so with nothing written it is only told to speak.
 */
export const talkingHeadMotion = (visualDirection?: string) =>
  (visualDirection?.trim() || "The person speaks to the camera.").slice(0, MOTION_PROMPT_LIMIT);

/**
 * The video is filmed from this one picture, so it must be one frame: the character once, looking
 * at the viewer. Without this line the image model has answered a direction like "zoom in and out"
 * with a collage of zoom levels, and several reference pictures with a grid of them, and the video
 * model then animates the whole collage.
 */
const ONE_FRAME =
  "Make one single picture: one frame that shows the character once, looking at the viewer, as the first frame of a video where they talk. No collage, grid, split screen, panels, or repeated copies of the character.";

/**
 * A direction is written for the whole video, so it can ask for things one picture can't show:
 * zooms, cuts, pacing. Those are for the video that follows, and drawing them is what makes a
 * collage, so the image model is told to leave them out.
 */
const DIRECTION_LEAD =
  "Direction for where they are and how they look (leave out anything in it about camera moves, zooms, cuts, or editing, which is for the video that follows):";

/** "Picture 2" or "Pictures 2 to 4", for `count` pictures starting at `first`. */
const pictureRange = (first: number, count: number) =>
  count === 1 ? `Picture ${first}` : `Pictures ${first} to ${first + count - 1}`;

/** "Picture 1", "Pictures 1 and 3", "Pictures 1, 2 and 4". */
const pictureList = (numbers: readonly number[]) => {
  if (numbers.length === 1) return `Picture ${numbers[0]}`;
  return `Pictures ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
};

// ---------------------------------------------------------------------------
// The still brief: what each picture is for, and the direction rewritten to name them.
//
// The image model gets every picture in one unlabelled list, and people write things like "just
// like in the image". So before the still is drawn, a vision model looks at the pictures and the
// direction together, says what each picture is for, and rewrites the direction so it names each
// picture by number and describes only that one frame. The call itself is in ugc-still-brief.ts;
// the rules below have no network in them, so they can be tested.

export const STILL_PICTURE_ROLES = ["character", "place", "thing", "outfit", "pose", "other"] as const;
export type StillPictureRole = (typeof STILL_PICTURE_ROLES)[number];

export interface StillBrief {
  /** One entry per picture, in the order the image model gets them. `picture` counts from 1. */
  pictures: { picture: number; role: StillPictureRole; shows: string }[];
  /** The direction for this one frame, naming the pictures it uses. Empty when there was nothing to say. */
  direction: string;
}

/** What is known about the pictures before anyone looks at them. */
export interface StillPictureCounts {
  /** The character's own pictures, sent first. */
  own: number;
  /** Pictures given with the direction, sent next. */
  pictures: number;
  /** A product photo, sent last. */
  hasProduct: boolean;
}

const MAX_SHOWS = 240;
const MAX_BRIEF_DIRECTION = 900;

/** What the vision model is asked. It sees the pictures after this text, in order. */
export const stillBriefRequest = (counts: StillPictureCounts, direction: string) => {
  const own = Math.max(1, counts.own);
  const total = own + counts.pictures + (counts.hasProduct ? 1 : 0);
  return [
    `These ${total} pictures, in order, will be used to draw the first frame of a short video in which one character talks to the camera.`,
    `${pictureRange(1, own)} ${own === 1 ? "is" : "are"} known to show that character.`,
    counts.hasProduct ? `Picture ${total} is known to be a product to show.` : "",
    direction ? `The person's direction for the video: "${direction}"` : "The person gave no direction.",
    "For every picture, say what it is for:",
    "- character: it shows the same character as picture 1, such as another angle of them.",
    "- place: a room, a location, or a background to put the character in. Someone else being in it does not change that.",
    "- thing: a product or an object to show or hold.",
    "- outfit: clothes or accessories for the character to wear.",
    "- pose: how the character is posed or framed.",
    "- other: anything else.",
    "In `shows`, say in one short sentence what to take from the picture. For a place, describe the place and not the people in it.",
    "Then write `direction`: the person's direction rewritten for that single first frame. Say where the character is, what they wear, what is with them, and how they are framed, only as far as the person asked or the pictures show.",
    'Name every picture it relies on as "picture N", in place of words like "the image", "this photo", or "the attached picture".',
    "Leave out anything about camera moves, zooms, cuts, pacing, editing, captions, or the voice: those are for the video, not this frame.",
    "Add nothing the person did not ask for. With no direction, write one short sentence saying how the pictures are used.",
  ]
    .filter(Boolean)
    .join("\n");
};

const isRole = (value: unknown): value is StillPictureRole =>
  typeof value === "string" && (STILL_PICTURE_ROLES as readonly string[]).includes(value);

/**
 * The vision model's answer, made safe to build a prompt from: one entry for each picture that was
 * sent, in order. What is already known wins over what the model said: the character's own
 * pictures are the character, and a product photo is a thing. A picture it skipped is "other".
 */
export const normalizeStillBrief = (raw: unknown, counts: StillPictureCounts, direction: string): StillBrief => {
  const own = Math.max(1, counts.own);
  const total = own + counts.pictures + (counts.hasProduct ? 1 : 0);
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const answers = Array.isArray(record.pictures) ? (record.pictures as unknown[]) : [];
  const answerFor = (picture: number) => {
    const found = answers.find((item) => item && typeof item === "object" && (item as Record<string, unknown>).picture === picture);
    return (found ?? {}) as Record<string, unknown>;
  };
  const pictures = Array.from({ length: total }, (_, index) => {
    const picture = index + 1;
    const answer = answerFor(picture);
    const shows = typeof answer.shows === "string" ? answer.shows.trim().replace(/\s+/g, " ").slice(0, MAX_SHOWS) : "";
    const role: StillPictureRole =
      picture <= own ? "character" : counts.hasProduct && picture === total ? "thing" : isRole(answer.role) ? answer.role : "other";
    return { picture, role, shows };
  });
  const rewritten = typeof record.direction === "string" ? record.direction.trim().replace(/\s+/g, " ").slice(0, MAX_BRIEF_DIRECTION) : "";
  return { pictures, direction: rewritten || direction.trim() };
};

/** A sentence that ends with a full stop, or nothing. */
const sentence = (text: string) => (text ? ` ${/[.!?]$/.test(text) ? text : `${text}.`}` : "");

/** The line for one picture that is not the character, from what the brief said it is for. */
const stillPictureLine = (item: StillBrief["pictures"][number]) => {
  const what = sentence(item.shows);
  switch (item.role) {
    case "place":
      return `Picture ${item.picture} is the place:${what} Put the character there, in place of the background of their own pictures. Anyone who appears in picture ${item.picture} is left out.`;
    case "thing":
      return `Picture ${item.picture} is a thing to show:${what} Keep its exact shape, colors, and label.`;
    case "outfit":
      return `Picture ${item.picture} is what the character wears:${what}`;
    case "pose":
      return `Picture ${item.picture} shows how the character is posed and framed:${what}`;
    default:
      return `Picture ${item.picture} goes with the direction:${what}`;
  }
};

/**
 * The still a UGC video starts from. It keeps the character as their pictures show them, in the
 * same art style, so a drawn character stays drawn and a photo stays a photo. Otherwise it follows
 * only what the person wrote and the pictures they gave. Nothing else is added.
 *
 * The image model gets every picture in one unlabelled list, so each is named here by its place in
 * that list: the character's own pictures first, then the ones given with the direction, then a
 * product photo. Calling them "subject" and "reference" pictures did not work: asked for the room
 * from a second picture that had another presenter in it, the model could not tell which picture
 * was the character and kept the character's own room.
 *
 * With a `brief` (see above), each picture is introduced by what it is for and the direction is
 * the rewritten one. Without it, the pictures are introduced by position only and the direction is
 * the person's own words.
 */
export const ugcStillPrompt = (input: {
  /** Pictures of the character, sent first. At least one. */
  characterPictures?: number;
  /** Pictures given with the direction: a place, a thing, an outfit. Sent after the character's. */
  pictures?: number;
  /** A product photo, sent last. */
  hasProduct: boolean;
  direction?: string;
  brief?: StillBrief | null;
}) => {
  if (input.brief) {
    const characters = input.brief.pictures.filter((item) => item.role === "character").map((item) => item.picture);
    return [
      characters.length <= 1
        ? `Picture ${characters[0] ?? 1} shows the character. Keep how they look, and the same art style.`
        : `${pictureList(characters)} show the character, the same one each time. Keep how they look, and the same art style.`,
      ONE_FRAME,
      ...input.brief.pictures.filter((item) => item.role !== "character").map(stillPictureLine),
      input.brief.direction ? `Direction for this frame: ${input.brief.direction}` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const direction = input.direction?.trim() ?? "";
  const own = Math.max(1, input.characterPictures ?? 1);
  const pictures = input.pictures ?? 0;
  const one = pictures === 1;
  return [
    own === 1
      ? "Picture 1 shows the character. Keep how they look, and the same art style."
      : `${pictureRange(1, own)} show the character, the same one each time. Keep how they look, and the same art style.`,
    ONE_FRAME,
    pictures > 0
      ? [
          `${pictureRange(own + 1, pictures)} ${one ? "goes" : "go"} with the direction: ${one ? "it shows" : "each shows"} something to use, such as a place or background, a thing, an outfit, or a pose.`,
          direction ? "Use it the way the direction says." : "With no direction about it, show what it shows with the character.",
          `When the place or background is what is wanted, put the character in that place, in place of the background of ${own === 1 ? "picture 1" : "their own pictures"}.`,
          `Anyone else who appears in ${one ? "that picture" : "those pictures"} is left out: only the character is in the frame.`,
          "Keep the exact shape, colors, and label of any thing taken from them.",
        ].join(" ")
      : "",
    input.hasProduct
      ? `Picture ${own + pictures + 1} is a product: include it, keeping its exact shape, colors, and label.`
      : "",
    direction ? `${DIRECTION_LEAD} ${direction}` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

/** Width and height of a centered crop with this aspect, kept a little above center so the face stays in. */
export const cropForFormat = (width: number, height: number, format: VideoFormat) => {
  const [w, h] = format.split(":").map(Number);
  const target = w / h;
  const even = (value: number) => Math.max(2, Math.floor(value / 2) * 2);
  if (width / height > target) {
    const cropWidth = even(height * target);
    return { width: cropWidth, height: even(height), x: Math.floor((width - cropWidth) / 2), y: 0 };
  }
  const cropHeight = even(width / target);
  // Faces sit in the upper part of most portraits, so a third of the spare height goes above.
  return { width: even(width), height: cropHeight, x: 0, y: Math.floor((height - cropHeight) / 3) };
};
