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
 */
export const ugcStillPrompt = (input: {
  /** Pictures of the character, sent first. At least one. */
  characterPictures?: number;
  /** Pictures given with the direction: a place, a thing, an outfit. Sent after the character's. */
  pictures?: number;
  /** A product photo, sent last. */
  hasProduct: boolean;
  direction?: string;
}) => {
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
