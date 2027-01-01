import { CAPTION_PRESETS } from "@/lib/editor/caption-presets";
import { z } from "zod";
import { CROP_RATIOS, MIN_CROP } from "@/lib/editor/crop";
import {
  AUDIO_ROLES,
  BLEND_MODES,
  DIRECTIONS,
  FIT_MODES,
  IMAGE_MOTIONS,
  KEY_COLORS,
  LOOK_IDS,
  MOVEMENTS,
  TEXT_ALIGNS,
  TEXT_ANIMATIONS,
  TRACK_KINDS,
  TRANSITION_TYPES,
} from "@/lib/editor/schema";
import { defineTool } from "@/lib/tools/define";
import { idField } from "@/lib/tools/fields";
import { GENERATION_MODEL_IDS } from "@/lib/video/models";
import { MAX_PROMPT_LENGTH, VIDEO_FORMATS } from "@/lib/video/schema";
import { MAX_SKIT_BEATS, MAX_SKIT_HOLD, MAX_SKIT_SHOT, MAX_SKIT_SOUND } from "@/lib/video/skit";
import { CUTTING_EDITS, cuttingTools } from "./edit-cutting";
import { editTool, free, positionField, projectField } from "./edit-shared";

/** Edits that place a file from the library. */
const FILE_EDITS = ["edit_add_media", "edit_add_music", "edit_replace_media"] as const;
export type FileEdit = (typeof FILE_EDITS)[number];

/** Edit tools that edit_batch can run. They change only the timeline. */
export const BATCHABLE_EDITS = [
  "edit_add_text",
  "edit_update_text",
  "edit_trim",
  "edit_split",
  "edit_remove",
  "edit_move",
  "edit_set_volume",
  "edit_set_project",
  "edit_add_track",
  "edit_update_track",
  "edit_remove_track",
  "edit_reorder_track",
  "edit_duplicate",
  "edit_crossfade",
  "edit_set_transition",
  "edit_set_transform",
  "edit_style_text",
  "edit_style_captions",
  "edit_remove_captions",
  "edit_caption_preset",
  "edit_set_audio",
  "edit_separate_sound",
  "edit_set_image_motion",
  "edit_crop",
  "edit_set_effects",
  ...CUTTING_EDITS,
  ...FILE_EDITS,
] as const;

const oneClip =
  "The finished video is one clip. Split it, then remove the piece you do not want.";

export const timelineEditTools = [
  defineTool({
    name: "edit_read_timeline",
    title: "Read the timeline",
    category: "editor",
    summary:
      "List the tracks and clips in the open project, with ids and times in seconds. The sound field says whether a Voiceover clip was added after filming.",
    whenToUse: [
      "Before any edit, so you use real clip ids.",
      "When they ask what is on the timeline, or where a voice is coming from.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      detail: z
        .boolean()
        .optional()
        .describe("True adds every clip property (crop, effects, camera move, transform, opacity, text style, transitions, fades, trim) and the media list."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_add_text",
    title: "Add text",
    category: "editor",
    summary: "Add a title or caption on the text track. Free.",
    whenToUse: ["They want words on screen, such as a title at the start."],
    avoidWhen: ["They want spoken captions for the whole video. Use edit_add_captions."],
    inputSchema: z.object({
      projectId: projectField(),
      text: z.string().trim().min(1).max(200).describe("The words on screen."),
      startSec: z.number().min(0).optional().describe("When the words appear, in seconds. Defaults to 0."),
      endSec: z.number().min(0).optional().describe("When the words leave, in seconds. Defaults to 3 seconds later."),
      position: positionField(),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_update_text",
    title: "Update text",
    category: "editor",
    summary: "Change the words or the position of a text clip. Free.",
    whenToUse: ["A title is already on the timeline and they want different words or placement."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Text clip id from edit_read_timeline."),
      text: z.string().trim().min(1).max(200).optional().describe("Replacement words."),
      position: positionField(),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_trim",
    title: "Trim a clip",
    category: "editor",
    summary: `Move a clip's start or end. Free. ${oneClip}`,
    whenToUse: ["They want the video shorter, or a title to end sooner."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      startSec: z.number().min(0).optional().describe("New start, in seconds."),
      endSec: z.number().min(0).optional().describe("New end, in seconds."),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_split",
    title: "Split a clip",
    category: "editor",
    summary: `Cut one clip into two at a time. Free. ${oneClip}`,
    whenToUse: ["They want to drop or move part of the video, not the whole clip."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      atSec: z.number().min(0).describe("Where to cut, in seconds, inside the clip."),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_remove",
    title: "Remove a clip",
    category: "editor",
    summary: `Delete a clip. Free. ${oneClip}`,
    whenToUse: [
      "They want a title, a song, a Voiceover clip, or a split piece gone.",
      "They want a voice that was added after filming taken off. Remove the Voiceover clip. That is free.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      ripple: z.boolean().optional().describe("When true, later clips on that track slide left to close the gap."),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_move",
    title: "Move a clip",
    category: "editor",
    summary: "Slide a clip to a new start time, or onto another track of the same kind. Free.",
    whenToUse: ["They want a title or song to start later or earlier.", "They want a clip on a different layer. Pass trackId."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      startSec: z.number().min(0).optional().describe("New start, in seconds. Omit to keep the start when only changing track."),
      trackId: idField("Track to move it onto. Must be the same kind (visual, text, audio).").optional(),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_add_music",
    title: "Add music",
    category: "editor",
    summary: "Lay a song, a sound effect, or an attached audio file on the audio track. Free.",
    whenToUse: [
      "They want music under the cut. Use a song id, an upload key, or the attached audio.",
      "They want a sound effect at a moment. Pass role sfx, startSec, and the upload key; sfx defaults to full volume and no fades.",
    ],
    avoidWhen: ["They want a new music video from scratch. Use make_music_video."],
    inputSchema: z.object({
      projectId: projectField(),
      songId: idField("Song id from list_songs or compose_song.").optional(),
      mediaKey: z.string().trim().min(1).optional().describe("Upload key for an audio file. Omit to use the attached audio."),
      startSec: z.number().min(0).optional().describe("When the song starts, in seconds. Defaults to 0."),
      volume: z.number().min(0).max(2).optional().describe("Loudness from 0 to 2. Defaults to 0.35."),
      fadeInSec: z.number().min(0).optional().describe("Fade in, in seconds."),
      fadeOutSec: z.number().min(0).optional().describe("Fade out, in seconds."),
      seconds: z.number().positive().optional().describe("Length when the file's length is unknown."),
      role: z.enum(["music", "sfx"]).optional().describe("music (default) or sfx."),
      durationSec: z.number().positive().optional().describe("Play only this many seconds of it. Left out, music stops with the picture."),
      sourceStartSec: z.number().min(0).optional().describe("Where in the song to start, such as its chorus, in seconds of the file."),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_set_volume",
    title: "Set volume",
    category: "editor",
    summary:
      "Change a clip's volume, or mute a track. Free. Turn down the Voiceover clip, or set an older mixed video clip to 0.",
    whenToUse: [
      "The song or the Voiceover clip is too loud, or they want a track silent.",
      "sound.kind is mixed. Set sound.videoItemId to volume 0. That silences the whole older clip.",
    ],
    avoidWhen: ["They want the voice gone and a Voiceover clip is on the Audio track. Use edit_remove. Do not start a new video."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Audio or video clip id.").optional(),
      trackId: idField("Track id to mute or unmute.").optional(),
      volume: z.number().min(0).max(2).optional().describe("Loudness from 0 to 2."),
      muted: z.boolean().optional().describe("With trackId: true mutes, false unmutes. Defaults to true."),
    }),
    effects: free,
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_add_captions",
    title: "Add captions",
    category: "editor",
    summary: "Put the spoken words on screen as timed text. Uses the video's script, or a transcript. Free.",
    whenToUse: ["They want captions on the open project."],
    avoidWhen: ["There is no project yet. add_captions makes a new captioned video and spends credits."],
    inputSchema: z.object({ projectId: projectField() }),
    effects: { readOnly: false, spendsCredits: false, destructive: false, longRunning: true },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
];

const textStyleFields = () => ({
  fontFamily: z.string().trim().min(1).max(80).optional().describe("CSS font family, e.g. Inter, Georgia, Impact."),
  fontSize: z.number().min(8).max(400).optional().describe("Size in pixels on the full-size frame. Titles 60-110, captions 36-48."),
  fontWeight: z.number().int().min(100).max(900).optional().describe("100 thin to 900 black. 700 is bold."),
  color: z.string().trim().max(40).optional().describe("Text color, e.g. #FFFFFF or rgb(255,200,0)."),
  background: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .describe("Box behind the words, e.g. rgba(0,0,0,0.55). null removes the box."),
  align: z.enum(TEXT_ALIGNS).optional().describe("left, center, or right."),
  position: positionField(),
  animationIn: animationField("How the words appear."),
  animationOut: animationField("How the words leave."),
  uppercase: z.boolean().optional().describe("Show it in capitals."),
  italic: z.boolean().optional().describe("True slants the letters."),
  letterSpacing: z.number().min(-10).max(40).optional().describe("Extra space between letters, in pixels. Cinema titles use 6 to 20."),
  outline: z
    .object({ color: z.string().trim().max(40).optional(), width: z.number().min(0).max(40) })
    .nullable()
    .optional()
    .describe("A line around the letters, in pixels. It keeps words readable over any picture. null removes it."),
  shadow: z.string().trim().max(200).nullable().optional().describe('CSS text-shadow, e.g. "0 4px 18px rgba(0,0,0,0.6)". null removes it.'),
  radius: z.number().min(0).max(400).optional().describe("Rounded corners of the box behind the words, in pixels."),
});

const animationField = (description: string) =>
  z
    .object({
      type: z.enum(TEXT_ANIMATIONS).describe("fade, slide, rise, zoom, blur, reveal (uncovered from one side), typewriter, tracking (letters closing up), pop (a small bounce), or none."),
      seconds: z.number().min(0).max(3).optional().describe("Length of the animation."),
    })
    .optional()
    .describe(description);

export const moreEditTools = [
  ...cuttingTools,
  editTool({
    name: "edit_set_project",
    title: "Rename or reshape",
    summary: "Rename an edit timeline or change its frame (9:16, 1:1, 16:9). Free.",
    whenToUse: ["They want a different title or aspect ratio for the edit."],
    inputSchema: z.object({
      projectId: projectField(),
      title: z.string().trim().min(1).max(120).optional().describe("New project title."),
      format: z.enum(VIDEO_FORMATS).optional().describe("New frame. Clips keep their framing; check with edit_read_timeline."),
    }),
  }),
  editTool({
    name: "edit_add_track",
    title: "Add a track",
    summary: "Add a visual, text, or audio track (a layer). Free.",
    whenToUse: ["They want another layer: a picture-in-picture, a second title row, or music and sound effects on separate lanes."],
    inputSchema: z.object({
      projectId: projectField(),
      kind: z.enum(TRACK_KINDS).describe("visual for video and pictures, text for titles, audio for sound."),
      name: z.string().trim().max(60).optional().describe("Track name."),
      index: z.number().int().min(0).optional().describe("Position in the track list, 0 first. Omit to add at the end."),
    }),
  }),
  editTool({
    name: "edit_update_track",
    title: "Update a track",
    summary: "Rename a track, or mute, hide, lock, or unlock it. Free.",
    whenToUse: [
      "They want a layer silent, invisible, or protected from changes.",
      "An edit failed with \"This track is locked.\" Unlock it first, if they agree.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      trackId: idField("Track id from edit_read_timeline."),
      name: z.string().trim().max(60).optional().describe("New name."),
      muted: z.boolean().optional().describe("Silence an audio track."),
      hidden: z.boolean().optional().describe("Hide a visual or text track."),
      locked: z.boolean().optional().describe("Lock or unlock the track."),
    }),
  }),
  editTool({
    name: "edit_remove_track",
    title: "Remove a track",
    summary: "Delete a track and every clip on it. Free; edit_undo brings it back.",
    whenToUse: ["They want a whole layer gone."],
    avoidWhen: ["They want one clip gone. Use edit_remove."],
    inputSchema: z.object({ projectId: projectField(), trackId: idField("Track id from edit_read_timeline.") }),
  }),
  editTool({
    name: "edit_reorder_track",
    title: "Reorder a track",
    summary: "Move a track up or down the list. Later visual tracks draw on top. Free.",
    whenToUse: ["A layer should sit above or below another."],
    inputSchema: z.object({
      projectId: projectField(),
      trackId: idField("Track id from edit_read_timeline."),
      index: z.number().int().min(0).describe("New position, 0 first."),
    }),
  }),
  editTool({
    name: "edit_duplicate",
    title: "Duplicate a clip",
    summary: "Copy a clip. The copy goes right after the original unless you say where. Free.",
    whenToUse: ["They want a clip, title, or sound repeated."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      startSec: z.number().min(0).optional().describe("Where the copy starts."),
      trackId: idField("Track for the copy, same kind.").optional(),
    }),
  }),
  editTool({
    name: "edit_crossfade",
    title: "Crossfade two clips",
    summary: "Overlap two clips on the same track with a fade between them. Free.",
    whenToUse: ["They want a smooth blend from one clip into the next."],
    avoidWhen: ["They want any other kind of cut, or the video's length kept. Use edit_make_cut."],
    inputSchema: z.object({
      projectId: projectField(),
      firstId: idField("The earlier clip."),
      secondId: idField("The later clip."),
      seconds: z.number().min(0.03).max(3).optional().describe("Overlap length. Defaults to 0.4."),
    }),
  }),
  editTool({
    name: "edit_set_transition",
    title: "Set a transition",
    summary: "Set how one clip enters or leaves on its own, such as a fade in from black at the start. Free.",
    whenToUse: ["A clip, picture, scene, or title should fade, slide, wipe, or zoom in or out by itself: the first clip, the last one, a layer, a title."],
    avoidWhen: ["It is an audio clip. Use edit_set_audio fades.", "It is between two clips. Use edit_make_cut, which sets both sides and their footage."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      type: z.enum([...TRANSITION_TYPES, "none"]).describe("The transition, or none to remove it."),
      edge: z.enum(["in", "out", "both"]).optional().describe("Which end. Defaults to both."),
      seconds: z.number().min(0.03).max(3).optional().describe("Length. Defaults to 0.4."),
      direction: z.enum(DIRECTIONS).optional().describe("Which way it moves, for the types that move."),
    }),
  }),
  editTool({
    name: "edit_set_transform",
    title: "Position and size",
    summary: "Move, scale, rotate, fit, or fade a video, picture, or text clip on the frame. Free.",
    whenToUse: [
      "They want a picture-in-picture, a zoomed crop, a tilt, or a semi-transparent overlay.",
      "fillFrame true resets to centred, full size, unrotated.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Clip id from edit_read_timeline."),
      x: z.number().min(-200).max(200).optional().describe("Horizontal offset, percent of the frame width. 0 is centred."),
      y: z.number().min(-200).max(200).optional().describe("Vertical offset, percent of the frame height. 0 is centred, negative is up."),
      scale: z.number().min(0.05).max(10).optional().describe("Size. 1 fills the frame; 0.4 is a small inset. Video never shrinks below 1."),
      rotation: z.number().min(-360).max(360).optional().describe("Degrees clockwise."),
      fit: z.enum(FIT_MODES).optional().describe("cover crops to fill, contain shows the whole picture."),
      opacity: z.number().min(0).max(1).optional().describe("0 invisible to 1 solid. Not for text."),
      fillFrame: z.boolean().optional().describe("Reset position, size, and rotation first."),
    }),
  }),
  editTool({
    name: "edit_style_text",
    title: "Style text",
    summary: "Change the font, size, weight, color, box, alignment, position, and in/out animation of one or more text clips. Free.",
    whenToUse: ["They want titles bigger, bolder, a different color or font, without a box, or animated differently."],
    avoidWhen: ["They want every caption restyled. Use edit_style_captions."],
    inputSchema: z.object({
      projectId: projectField(),
      itemIds: z.array(z.string().trim().min(1)).min(1).max(200).describe("Text clip ids from edit_read_timeline."),
      ...textStyleFields(),
    }),
  }),
  editTool({
    name: "edit_style_captions",
    title: "Style captions",
    summary: "Restyle every caption at once: font, size, color, box, position, animation. Free.",
    whenToUse: ["They want the captions bigger, higher, yellow, without a box, and so on."],
    inputSchema: z.object({ projectId: projectField(), ...textStyleFields() }),
  }),
  editTool({
    name: "edit_caption_preset",
    title: "Caption style preset",
    summary: "Give every caption a ready-made look, like a creator's captions: font, colors, the spoken word lit up, words per line. Free.",
    whenToUse: [
      `They want the captions to look like a style: ${CAPTION_PRESETS.map((preset) => `${preset.id} (${preset.name})`).join(", ")}.`,
      "yellow-pop, green-word, red-box, and impact light up each word as it is said. karaoke and sing-along dim the words still to come. word-reveal shows words as they are said. one-word shows one word at a time.",
      "Timed captions are re-cut into lines of the preset's length. Other titles are left alone.",
    ],
    avoidWhen: [
      "There are no captions yet. Use edit_add_captions first.",
      "They want one part changed, like only the color or the size. Use edit_style_captions.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      presetId: z.enum(CAPTION_PRESETS.map((preset) => preset.id) as [string, ...string[]]).describe("The caption look."),
    }),
  }),
  editTool({
    name: "edit_remove_captions",
    title: "Remove captions",
    summary: "Delete every caption, keeping other titles. Free; edit_undo brings them back.",
    whenToUse: ["They want the captions gone, or want to add them again with a different style."],
    inputSchema: z.object({ projectId: projectField() }),
  }),
  editTool({
    name: "edit_set_audio",
    title: "Set sound",
    summary: "Change a clip's volume, fade its sound in or out, or mark an audio clip as music, sfx, or voice. Free.",
    whenToUse: [
      "The music should fade out at the end, a sound effect is too quiet, or a cut clicks.",
      "A fade of 0.03 to 0.1 s on both sides of a cut hides a click or a jump in background noise.",
    ],
    avoidWhen: ["The level should change along the way. Use edit_set_levels, or edit_duck for music under speech."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Audio or video clip id from edit_read_timeline."),
      volume: z.number().min(0).max(2).optional().describe("0 silent, 1 as recorded, 2 double."),
      fadeInSec: z.number().min(0).max(30).optional().describe("The sound fades in over this long. Not the picture."),
      fadeOutSec: z.number().min(0).max(30).optional().describe("The sound fades out over this long. Not the picture."),
      role: z.enum(AUDIO_ROLES).optional().describe("music, sfx, or voice. Audio clips only."),
    }),
  }),
  editTool({
    name: "edit_separate_sound",
    title: "Separate sound from video",
    summary: "Put a video clip's sound on an audio track as its own clip, in sync, so picture and sound move and trim apart. Free.",
    whenToUse: [
      "The sound should be trimmed, moved or kept apart from its picture: a voice carried over other pictures, a sound used somewhere else, a mistake cut from only one of them.",
    ],
    avoidWhen: ["They want a J-cut or an L-cut. edit_make_cut does it in one step.", "They only want it quieter or silent. Use edit_set_volume."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Video clip id from edit_read_timeline. The result's second changed id is the new sound clip."),
    }),
  }),
  editTool({
    name: "edit_set_image_motion",
    title: "Camera move on a clip",
    summary: "Give a picture or video clip a slow zoom or pan, or stop it. Free.",
    whenToUse: ["A clip should feel alive: Ken Burns zoom in, pan left, and so on."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Picture or video clip id from edit_read_timeline."),
      motion: z.enum([...IMAGE_MOTIONS, "none"]).describe("The move, or none."),
      amount: z.number().min(0).max(0.5).optional().describe("How far it travels, as a share of the frame. Defaults to 0.12."),
    }),
  }),
  editTool({
    name: "edit_crop",
    title: "Crop a clip",
    summary: "Keep only part of a video or picture clip's image, by shape or by an exact box, or undo the crop. The part that's kept fills the frame. Free.",
    whenToUse: [
      "They want the edges, a watermark, or a person cut out of the shot, or one part of it shown larger.",
      "ratio keeps the largest middle part of that shape. x, y, width and height pick an exact part, in percent of the original image.",
      "fit contain shows the whole crop, with empty space around it, instead of filling the frame.",
    ],
    avoidWhen: ["They want it shorter. Use edit_trim.", "They want the finished video in another shape. Use edit_set_project."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Video or picture clip id from edit_read_timeline."),
      ratio: z.enum(CROP_RATIOS).optional().describe("Shape to keep, from the middle. Leave out to pass a box."),
      x: z.number().min(0).max(100).optional().describe("Left edge of the part to keep, percent of the image's width."),
      y: z.number().min(0).max(100).optional().describe("Top edge of the part to keep, percent of the image's height."),
      width: z.number().min(MIN_CROP).max(100).optional().describe("Width to keep, percent of the image's width."),
      height: z.number().min(MIN_CROP).max(100).optional().describe("Height to keep, percent of the image's height."),
      fit: z.enum(FIT_MODES).optional().describe("cover fills the frame with the crop, contain shows all of it."),
      reset: z.boolean().optional().describe("Show the whole image again."),
    }),
  }),
  editTool({
    name: "edit_set_effects",
    title: "Effects on clips",
    summary: "Grade and treat video and picture clips: color looks, exposure and color, blur, vignette, mirror, green screen, blend modes, and movement such as handheld, shake or glitch. Free.",
    whenToUse: [
      "They want it black and white, vintage, warmer, brighter, blurred, flipped, or with a glitch or shake.",
      "Only what you pass changes. 0, none or false turns one thing off; reset true clears the rest first.",
      "For an effect on part of a clip, edit_split it first.",
      "To match two shots, change brightness, contrast, warmth and tint on one until an edit_review shows them alike. Put a look on afterwards, on all of them.",
    ],
    avoidWhen: ["They want a slow zoom or pan. Use edit_set_image_motion.", "They want a fade between clips. Use edit_make_cut."],
    inputSchema: z.object({
      projectId: projectField(),
      itemIds: z
        .array(z.string().trim().min(1))
        .min(1)
        .max(200)
        .optional()
        .describe("Video or picture clip ids from edit_read_timeline. Omit for every one of them."),
      look: z.enum([...LOOK_IDS, "none"]).optional().describe("A ready-made color look. cinematic is teal and orange, film is a soft print, bleach is harsh and gray, bw is black and white, noir is high-contrast black and white."),
      brightness: z.number().min(-100).max(100).optional().describe("0 is unchanged."),
      contrast: z.number().min(-100).max(100).optional().describe("0 is unchanged."),
      saturation: z.number().min(-100).max(100).optional().describe("0 is unchanged, -100 is grey."),
      warmth: z.number().min(-100).max(100).optional().describe("Below 0 is cooler, above 0 warmer."),
      tint: z.number().min(-100).max(100).optional().describe("Below 0 is greener, above 0 more magenta."),
      shadows: z.number().min(-100).max(100).optional().describe("The dark half only. Above 0 opens it up."),
      highlights: z.number().min(-100).max(100).optional().describe("The bright half only. Below 0 calms a blown sky."),
      fade: z.number().min(0).max(100).optional().describe("Lifts black to gray, like an old print."),
      blur: z.number().min(0).max(100).optional().describe("0 is sharp."),
      vignette: z.number().min(0).max(100).optional().describe("How dark the corners get."),
      mirror: z.boolean().optional().describe("Flip left to right."),
      movement: z.enum([...MOVEMENTS, "none"]).optional().describe("Movement that runs for the whole clip."),
      key: z.enum([...KEY_COLORS, "none"]).optional().describe("Make a green or blue screen see-through, so the layer under it shows."),
      keyStrength: z.number().min(0).max(100).optional().describe("How much of the screen color goes. Defaults to 50."),
      blend: z.enum([...BLEND_MODES, "normal"]).optional().describe("How the clip mixes with the layers under it. screen for light leaks and fire on black, multiply for paper and ink."),
      reset: z.boolean().optional().describe("Clear every effect first."),
    }),
  }),
  defineTool({
    name: "edit_add_media",
    title: "Add a picture, clip, or sound",
    category: "editor",
    summary: "Put an uploaded picture, video, or audio file, or one of their finished videos, on the timeline. Free.",
    whenToUse: [
      "They want a B-roll clip, a logo, a picture, or a sound placed at a time, or another of their videos joined on.",
      "Get a key with list_uploads or import_media_from_url, or a videoId from list_my_videos.",
    ],
    avoidWhen: ["It is a song or background music. edit_add_music sets music defaults."],
    inputSchema: z.object({
      projectId: projectField(),
      mediaKey: z.string().trim().min(1).max(200).optional().describe("Upload key of a picture, video, or audio file."),
      videoId: idField("A finished video from list_my_videos, placed as a clip.").optional(),
      placement: z
        .enum(["end", "over", "insert"])
        .optional()
        .describe("Videos and pictures: end joins it after the last clip; over covers the video from startSec, on a layer above it; insert opens the main track at startSec and pushes the rest later."),
      sourceStartSec: z.number().min(0).optional().describe("Where in the file to start, in seconds of the file. With durationSec it picks the exact part to use."),
      startSec: z.number().min(0).optional().describe("Where it starts. Defaults to 0. Not used with placement end."),
      durationSec: z.number().positive().max(600).optional().describe("How long it shows. Pictures default to 3 s; clips and sounds to their length."),
      trackId: idField("Track to put it on, instead of placement. Defaults to the first unlocked track of the right kind.").optional(),
      role: z.enum(AUDIO_ROLES).optional().describe("For audio: music, sfx, or voice."),
    }),
    effects: { readOnly: false, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  editTool({
    name: "edit_replace_media",
    title: "Replace a clip's file",
    summary: "Swap the file a clip shows or plays for another one, keeping its place, length, move, look and transitions. Free.",
    whenToUse: ["A better take, a new version of a shot, or another picture should stand exactly where this one does."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: idField("Video, picture or audio clip id from edit_read_timeline."),
      mediaKey: z.string().trim().min(1).max(200).optional().describe("Upload key of a file of the same kind."),
      videoId: idField("Or a finished video from list_my_videos.").optional(),
      sourceStartSec: z.number().min(0).optional().describe("Where in the new file to start."),
    }),
  }),
  defineTool({
    name: "edit_plan_shots",
    title: "Plan new shots for the end",
    category: "editor",
    summary:
      "Plan and price new shots that carry the video on from the last frame of the timeline, with the same character, look and model. Free; nothing is filmed.",
    whenToUse: [
      "They want the video to go on: more beats, more lines, a new ending.",
      "Write it like a skit: [what the character does] then the line they say, one beat per shot. A beat with no line, or a video with no character, sets the last frame in motion as described.",
      "Show them the plan and credits, then film it with edit_add_shot, passing the same script and the plan's shots.",
    ],
    avoidWhen: ["They want a clip they already have. Use edit_add_media."],
    inputSchema: z.object({
      projectId: projectField(),
      script: z.string().trim().min(3).max(MAX_PROMPT_LENGTH).describe("What happens next: [action] then the line, one beat per shot."),
      model: z.enum(GENERATION_MODEL_IDS).optional().describe("Video model id from list_models. Defaults to the one the video was made with."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_add_shot",
    title: "Film new shots at the end",
    category: "editor",
    summary:
      "Film the shots edit_plan_shots planned. The first starts on the last frame of the timeline; the finished shots are added to the end of the main track on their own. Spends credits. Long-running.",
    whenToUse: [
      "They approved a plan from edit_plan_shots. Pass the same script, model and its shots.",
      "Poll get_video with the jobId. When it's ready the shots are already on the timeline; edit_read_timeline shows them.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      script: z.string().trim().min(3).max(MAX_PROMPT_LENGTH).describe("The same script edit_plan_shots planned."),
      model: z.enum(GENERATION_MODEL_IDS).optional().describe("The modelId edit_plan_shots returned."),
      plan: z
        .array(
          z.object({
            shot: z.string().trim().min(1).max(MAX_SKIT_SHOT),
            seconds: z.number().int().min(1).max(90),
            sound: z.string().trim().max(MAX_SKIT_SOUND).optional(),
            soundAt: z.number().min(0).max(90).optional(),
            hold: z.number().min(0).max(MAX_SKIT_HOLD).optional(),
          }),
        )
        .max(MAX_SKIT_BEATS)
        .optional()
        .describe("The shots edit_plan_shots returned, unchanged or edited. Omit for a shot with no lines."),
    }),
    effects: { readOnly: false, spendsCredits: true, destructive: false, longRunning: true },
    approval: "user",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    approvalDetail: (input) => `new shots · ${Array.isArray(input.plan) && input.plan.length ? `${input.plan.length} shots` : "1 shot"}`,
  }),
  editTool({
    name: "edit_batch",
    title: "Several edits at once",
    summary: "Apply a list of edits in order as one change, so they land together and undo together. Free.",
    whenToUse: [
      "You have several edits planned, e.g. trim three clips and restyle the titles.",
      "Each op names an edit tool and its arguments, without projectId.",
      'An op can use a clip an earlier op made or changed: "$2" is the first clip of op 2, "$2.3" its third, "$2.last" its last. Split a clip in op 1 and its right half is "$1.2".',
    ],
    avoidWhen: ["Adding captions. Call edit_add_captions on its own, after the cut is settled."],
    inputSchema: z.object({
      projectId: projectField(),
      ops: z
        .array(
          z.object({
            tool: z.enum(BATCHABLE_EDITS).describe("The edit tool to run."),
            args: z.record(z.string(), z.unknown()).describe("That tool's arguments, without projectId."),
          }),
        )
        .min(1)
        .max(100)
        .describe("Edits to apply, in order. If any fails, none are saved."),
    }),
  }),
  editTool({
    name: "edit_undo",
    title: "Undo the last edit",
    summary: "Put the timeline back to how it was before the last agent edit. Free.",
    whenToUse: ["They don't like the last change, or an edit went wrong."],
    avoidWhen: ["They want an older version. Use edit_list_revisions and edit_restore_revision."],
    inputSchema: z.object({ projectId: projectField() }),
  }),
  defineTool({
    name: "edit_list_revisions",
    title: "List edit history",
    category: "editor",
    summary: "List saved versions of the timeline, newest first, with what changed. Free.",
    whenToUse: ["They want to go back further than one undo, or see what changed."],
    inputSchema: z.object({ projectId: projectField() }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  editTool({
    name: "edit_restore_revision",
    title: "Restore a version",
    summary: "Put back a saved version from edit_list_revisions. The current timeline is kept as a version too. Free.",
    whenToUse: ["They want the edit as it was at an earlier point."],
    inputSchema: z.object({ projectId: projectField(), revisionId: idField("Revision id from edit_list_revisions.") }),
  }),
  defineTool({
    name: "edit_revert_to_original",
    title: "Revert to the original",
    category: "editor",
    summary: "Throw away every edit and rebuild the timeline from the source video. edit_undo can still bring the edits back.",
    whenToUse: ["They want to start the edit over from the generated video."],
    inputSchema: z.object({ projectId: projectField() }),
    effects: { readOnly: false, spendsCredits: false, destructive: true, longRunning: false },
    approval: "user",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    approvalDetail: () => "Every edit is replaced with the original video",
  }),
];
