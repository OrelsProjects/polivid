import { z } from "zod";
import { PLAYBOOK_CHAPTER_IDS } from "@/lib/playbook/chapter-ids";
import { LETTERBOXES, SCREEN_LAYOUTS } from "@/lib/editor/arrange";
import { CUT_KINDS } from "@/lib/editor/cuts";
import { DIRECTIONS, EASINGS, MAX_KEYFRAMES, MAX_LEVELS, MAX_MARKERS, MAX_SPEED, MIN_SPEED, TRANSITION_TYPES } from "@/lib/editor/schema";
import { defineTool } from "@/lib/tools/define";
import { idField } from "@/lib/tools/fields";
import { MIN_CROP } from "@/lib/editor/crop";
import { editTool, projectField } from "./edit-shared";

/** The cutting-room tools edit_batch can run. */
export const CUTTING_EDITS = [
  "edit_make_cut",
  "edit_adjust_cut",
  "edit_cut_range",
  "edit_insert_gap",
  "edit_reorder_shots",
  "edit_set_speed",
  "edit_freeze_frame",
  "edit_keyframes",
  "edit_punch_in",
  "edit_split_screen",
  "edit_set_region",
  "edit_set_levels",
  "edit_duck",
  "edit_set_markers",
  "edit_fit_to_beats",
  "edit_set_finish",
] as const;

const clipField = (what = "Clip id from edit_read_timeline.") => idField(what);
const at = (what: string) => z.number().min(0).describe(`${what}, in seconds of the timeline.`);
const rangeField = () =>
  z.object({ startSec: at("Where it starts"), endSec: at("Where it ends") });

export const cuttingTools = [
  editTool({
    name: "edit_make_cut",
    title: "Make a cut",
    summary: "Join two neighboring clips with any kind of cut: straight, J-cut, L-cut, or one of 19 transitions. Free.",
    whenToUse: [
      "j: the next shot is heard before it is seen. l: the last shot is still heard after the picture changes. Both separate the sound for you.",
      "fade is a dissolve. dip-black and dip-white go through a color. flash, whip, push, slide, cover, wipe, soft-wipe, iris, clock, split, spin, zoom, cross-zoom, blur, glitch and light-leak are the rest.",
      "straight takes any cut back to a plain one and closes the gap.",
      "Two neighboring sounds can be joined with fade.",
    ],
    avoidWhen: ["Only one clip should fade in or out, such as at the very start or end. Use edit_set_transition."],
    inputSchema: z.object({
      projectId: projectField(),
      firstId: clipField("The earlier clip."),
      secondId: clipField("The clip after it, on the same track."),
      kind: z.enum([...CUT_KINDS, ...TRANSITION_TYPES]).describe("The kind of cut."),
      seconds: z.number().min(0.03).max(5).optional().describe("How long the sound leads or trails (default 0.5), or the transition lasts (each has its usual length)."),
      direction: z.enum(DIRECTIONS).optional().describe("Which way it moves, for push, slide, cover, whip, wipe, soft-wipe and split."),
      method: z
        .enum(["auto", "handles", "overlap"])
        .optional()
        .describe("handles uses spare footage and keeps the video's length. overlap slides the later clip under the earlier one, so the video gets shorter. auto picks handles when there is enough spare footage."),
    }),
  }),
  editTool({
    name: "edit_adjust_cut",
    title: "Adjust a cut",
    summary: "The four trims editors use to fix a cut: ripple, roll, slip and slide. Sound, captions and titles stay in place with the picture. Free.",
    whenToUse: [
      "ripple: make a clip longer or shorter at one edge, and everything after moves to match.",
      "roll: move the cut between two clips earlier or later. Nothing else moves.",
      "slip: show an earlier or later part of the same footage in the same place.",
      "slide: move a clip between its neighbors, which get longer and shorter to fit.",
    ],
    avoidWhen: ["An edge should move and leave a gap. Use edit_trim."],
    inputSchema: z.object({
      projectId: projectField(),
      trim: z.enum(["ripple", "roll", "slip", "slide"]).describe("Which trim."),
      itemId: clipField("The clip to trim. For roll, the one before the cut."),
      nextId: clipField("For roll: the clip after the cut. Left out, the next one on the track.").optional(),
      edge: z.enum(["start", "end"]).optional().describe("For ripple: which edge. Defaults to end."),
      bySec: z
        .number()
        .min(-600)
        .max(600)
        .describe("How far. ripple and roll: above 0 moves the edge or cut later. slip: above 0 shows later footage. slide: above 0 moves the clip later."),
    }),
  }),
  editTool({
    name: "edit_cut_range",
    title: "Cut time out",
    summary: "Take one or more stretches of time out of every track at once, and close the gaps. Free.",
    whenToUse: [
      "Removing pauses, mistakes, filler, or whole sections in one call. All the times are as the timeline is now, so they don't shift under each other.",
      "Music plays on through the cut. cutMusic true cuts it too.",
      "close false lifts the footage out and leaves the gap. trackIds limits it to some tracks.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      ranges: z.array(rangeField()).min(1).max(200).describe("The stretches to take out."),
      close: z.boolean().optional().describe("Close the gaps. Defaults to true."),
      cutMusic: z.boolean().optional().describe("Cut the music as well. Defaults to false."),
      trackIds: z.array(z.string().trim().min(1)).min(1).max(50).optional().describe("Only these tracks. Left out, all of them."),
    }),
  }),
  editTool({
    name: "edit_insert_gap",
    title: "Open up time",
    summary: "Push everything from a moment on later, to make room. Free.",
    whenToUse: ["You need room for a title card, a pause, or a clip. For a clip, edit_add_media with placement insert does it in one step."],
    inputSchema: z.object({
      projectId: projectField(),
      atSec: at("Where the time opens"),
      seconds: z.number().min(0.04).max(600).describe("How much room to make."),
    }),
  }),
  editTool({
    name: "edit_reorder_shots",
    title: "Put the shots in another order",
    summary: "Reorder the shots of the main track, back to back. Each one takes its separated sound, captions and titles along. Music stays. Free.",
    whenToUse: ["The story works better in another order: the strongest moment first, a cold open, a flashback."],
    inputSchema: z.object({
      projectId: projectField(),
      itemIds: z.array(z.string().trim().min(1)).min(1).max(500).describe("Clip ids of the main track in the order you want. Any you leave out follow in their old order."),
    }),
  }),
  editTool({
    name: "edit_set_speed",
    title: "Speed, ramps and reverse",
    summary: "Play a clip faster, slower or backwards, slide its speed from one value to another, or make it fit a length. Free.",
    whenToUse: [
      "speed 0.5 is half speed, 2 is double. fitSec picks the speed that makes the clip exactly that long.",
      "speedTo ramps evenly from speed to speedTo over the clip.",
      "points is a real speed ramp: normal, slow on the hit, normal again. The speed slides between points, and the clip becomes a few pieces that play as one.",
      "Everything after the clip moves to match its new length, and captions over it stretch with it.",
    ],
    avoidWhen: ["Slow motion below 0.5 on ordinary footage: frames repeat, so it looks stepped."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Video or audio clip id. Audio can only take speed and fitSec."),
      speed: z.number().min(MIN_SPEED).max(MAX_SPEED).optional().describe("1 is as filmed."),
      speedTo: z.number().min(MIN_SPEED).max(MAX_SPEED).optional().describe("The speed at the clip's end. The clip then plays without its own sound."),
      fitSec: z.number().min(0.1).max(600).optional().describe("Make the clip this long by changing its speed."),
      reverse: z.boolean().optional().describe("Play it backwards, without its own sound. false puts it back."),
      points: z
        .array(z.object({ atSec: at("When"), speed: z.number().min(MIN_SPEED).max(MAX_SPEED) }))
        .min(2)
        .max(12)
        .optional()
        .describe("Speeds at moments of the clip, as the timeline is now."),
    }),
  }),
  editTool({
    name: "edit_freeze_frame",
    title: "Freeze a frame",
    summary: "Stop the picture on one frame for a while, then carry on. Everything after moves later. Free.",
    whenToUse: ["Naming a character, a punchline, holding the last frame under a closing title, or making a shot long enough for a line."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Video clip id."),
      atSec: z.number().min(0).optional().describe("The frame to hold, in seconds of the timeline. Left out, the clip's last frame."),
      seconds: z.number().min(0.1).max(60).optional().describe("How long it holds. Defaults to 1.5."),
    }),
  }),
  editTool({
    name: "edit_keyframes",
    title: "Animate a clip",
    summary: "Move, zoom, turn or fade a video, picture or text clip through points you set, with easing. Free.",
    whenToUse: [
      "A camera move that follows something, a picture flying in, text that drifts, a fade to half strength.",
      "Give only what changes. A value you leave out of a point keeps going between the points that have it.",
    ],
    avoidWhen: ["It is one plain zoom. edit_punch_in or edit_set_image_motion is quicker."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Video, picture or text clip id."),
      keyframes: z
        .array(
          z.object({
            atSec: at("When"),
            x: z.number().min(-400).max(400).optional().describe("Percent of the frame's width from the center."),
            y: z.number().min(-400).max(400).optional().describe("Percent of the frame's height from the center. Below 0 is up."),
            scale: z.number().min(0.05).max(10).optional().describe("1 fills the frame. Video can't go below 1."),
            rotation: z.number().min(-3600).max(3600).optional().describe("Degrees clockwise."),
            opacity: z.number().min(0).max(1).optional().describe("0 invisible to 1 solid."),
            ease: z.enum(EASINGS).optional().describe("How it arrives at this point. hold jumps there. Defaults to ease-in-out."),
          }),
        )
        .max(MAX_KEYFRAMES)
        .describe("The points. An empty list removes the animation."),
      add: z.boolean().optional().describe("Keep the points already there. Defaults to false, which replaces them."),
    }),
  }),
  editTool({
    name: "edit_punch_in",
    title: "Punch in",
    summary: "Go closer on part of a shot for a while: as a hard cut, a slow push, or a quick snap. Free.",
    whenToUse: [
      "Making one take look like two cameras, hiding a jump cut, or stressing a word or a reaction.",
      "cut jumps to the closer size, smooth pushes in slowly over the time, snap gets there in a fifth of a second.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Video or picture clip id."),
      scale: z.number().min(1.02).max(4).optional().describe("How much closer. Defaults to 1.25. Above 1.5 starts to look soft."),
      startSec: z.number().min(0).optional().describe("When it goes in, in seconds of the timeline. Defaults to the clip's start."),
      endSec: z.number().min(0).optional().describe("When it goes back out. Defaults to the clip's end."),
      x: z.number().min(0).max(100).optional().describe("What to go closer on, percent of the picture from the left. 50 is the middle."),
      y: z.number().min(0).max(100).optional().describe("Percent from the top. Faces are often at 30 to 40."),
      style: z.enum(["cut", "smooth", "snap"]).optional().describe("Defaults to cut."),
    }),
  }),
  editTool({
    name: "edit_split_screen",
    title: "Split screen",
    summary: "Show 2 to 4 clips at the same time: side by side, stacked, in a grid, or one in a corner of another. Free.",
    whenToUse: ["Two sides of a call, before and after, a reaction in the corner, several things at once."],
    inputSchema: z.object({
      projectId: projectField(),
      itemIds: z.array(z.string().trim().min(1)).min(2).max(4).describe("Clip ids in the order they fill the layout. They all start with the first."),
      layout: z.enum(SCREEN_LAYOUTS).describe("In the inset layouts the first clip stays full and the second goes in the corner."),
      gap: z.number().min(0).max(10).optional().describe("Space between the pictures, percent of the frame. Defaults to 0."),
      radius: z.number().min(0).max(50).optional().describe("Rounded corners. 50 makes a square inset round."),
      insetSize: z.number().min(10).max(60).optional().describe("Size of the corner picture, percent of the frame. Defaults to 32."),
    }),
  }),
  editTool({
    name: "edit_set_region",
    title: "Put a clip in a box",
    summary: "Show a video or picture clip in one part of the frame, with rounded corners if you like, or back at full size. Free.",
    whenToUse: ["A picture-in-picture at an exact place, a shape split screen doesn't offer, or making video smaller than the frame."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Video or picture clip id."),
      x: z.number().min(0).max(100).optional().describe("Left edge, percent of the frame."),
      y: z.number().min(0).max(100).optional().describe("Top edge, percent of the frame."),
      width: z.number().min(MIN_CROP).max(100).optional().describe("Percent of the frame."),
      height: z.number().min(MIN_CROP).max(100).optional().describe("Percent of the frame."),
      radius: z.number().min(0).max(50).optional().describe("Rounded corners, percent of the shorter side."),
      reset: z.boolean().optional().describe("Fill the frame again."),
    }),
  }),
  editTool({
    name: "edit_set_levels",
    title: "Ride the volume",
    summary: "Draw a volume line on a clip, so it gets louder and quieter where you say. Free.",
    whenToUse: ["Music that swells at the end, a dip under one line, a loud word brought down, a pulled-out silence before a hit."],
    avoidWhen: ["The music should drop under all the speech. Use edit_duck.", "The whole clip is too loud or quiet. Use edit_set_audio."],
    inputSchema: z.object({
      projectId: projectField(),
      itemId: clipField("Audio or video clip id."),
      points: z
        .array(z.object({ atSec: at("When"), db: z.number().min(-60).max(12).describe("Louder or quieter than the clip's own volume. 0 is unchanged, -6 is about half, -60 is silent.") }))
        .max(MAX_LEVELS)
        .describe("The volume slides in a straight line between points. An empty list removes the line."),
    }),
  }),
  editTool({
    name: "edit_duck",
    title: "Duck the music",
    summary: "Bring the music down while people talk, and back up between lines. Free.",
    whenToUse: ["There is music under speech. It follows the captions, or else every clip with its own sound, or the ranges you pass."],
    inputSchema: z.object({
      projectId: projectField(),
      itemIds: z.array(z.string().trim().min(1)).min(1).max(50).optional().describe("The clips to bring down. Defaults to all music."),
      byDb: z.number().min(1).max(40).optional().describe("How far down. Defaults to 12."),
      attackSec: z.number().min(0).max(3).optional().describe("How long the drop takes, ending as the words start. Defaults to 0.25."),
      releaseSec: z.number().min(0).max(5).optional().describe("How long the rise takes. Defaults to 0.6."),
      ranges: z.array(rangeField()).min(1).max(200).optional().describe("When someone talks, if you know better."),
    }),
  }),
  editTool({
    name: "edit_set_markers",
    title: "Markers and beats",
    summary: "Mark moments on the timeline, or lay a grid of beats from a song's tempo. Nothing is drawn on the video. Free.",
    whenToUse: ["Before cutting to music, or to keep notes on where things happen. edit_read_timeline lists them."],
    inputSchema: z.object({
      projectId: projectField(),
      add: z.array(z.object({ atSec: at("When"), label: z.string().trim().min(1).max(80) })).max(MAX_MARKERS).optional().describe("Markers to add."),
      bpm: z.number().min(40).max(220).optional().describe("Adds a beat marker on every beat of this tempo. analyze_media measures it."),
      firstBeatSec: z.number().min(0).optional().describe("When the first beat falls on the timeline. Defaults to 0."),
      every: z.number().int().min(1).max(32).optional().describe("Only every nth beat. 4 is once a bar in most songs."),
      clear: z.enum(["all", "beats"]).optional().describe("Remove markers first."),
    }),
  }),
  editTool({
    name: "edit_fit_to_beats",
    title: "Cut on the beat",
    summary: "Trim the shots of the main track so that every cut lands on a beat. Free.",
    whenToUse: ["A montage, a music video, or a fast promo. Uses the tempo you pass, or the beat markers on the timeline."],
    avoidWhen: ["There is speech in the shots: it trims their ends, and would cut words off."],
    inputSchema: z.object({
      projectId: projectField(),
      bpm: z.number().min(40).max(220).optional().describe("The song's tempo. Left out, the beat markers are used."),
      firstBeatSec: z.number().min(0).optional().describe("When the first beat falls on the timeline. Defaults to 0."),
      every: z.number().int().min(1).max(32).optional().describe("Cut only on every nth beat. Defaults to 1."),
      shortestSec: z.number().min(0.1).max(30).optional().describe("No shot gets shorter than this. Defaults to 0.4."),
    }),
  }),
  editTool({
    name: "edit_set_finish",
    title: "Finish the whole video",
    summary: "Settings for the whole video: cinema bars, film grain, the color behind the pictures, and the loudness of the export. Free.",
    whenToUse: [
      "A wide cinema shape inside the frame, a touch of grain, black behind fades, or bringing the sound to the level platforms play at.",
      "Only what you pass changes. none or 0 turns one off.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      letterbox: z.enum([...(Object.keys(LETTERBOXES) as [string, ...string[]]), "none"]).optional().describe("Shape of the picture between the bars. 2.39 is wide cinema, 1.85 is standard cinema."),
      grain: z.number().min(0).max(100).optional().describe("Film grain. 10 to 25 is subtle."),
      background: z.string().trim().max(40).optional().describe("CSS color shown where there is no picture, such as #000000. none puts the usual one back."),
      loudness: z
        .union([z.number().min(-31).max(-9), z.literal("none")])
        .optional()
        .describe("LUFS the export is brought to. -14 suits social video, -16 podcasts, -23 European TV. none leaves the mix as it is."),
    }),
  }),
  defineTool({
    name: "edit_check",
    title: "Check the edit",
    category: "editor",
    summary: "An instant look for mistakes in an edit: gaps, flash frames, sound out of sync, silence, text too fast to read, and the kind and rhythm of every cut. Free.",
    whenToUse: [
      "After every round of edits and always before export_edit. Fix the errors, look at the warnings, and use your judgement on the tips.",
      "It reads the timeline only. To see and hear the edit, use edit_review.",
    ],
    inputSchema: z.object({ projectId: projectField() }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "edit_review",
    title: "See and hear the edit",
    category: "editor",
    summary: "Draws the edit as a contact sheet of frames around every cut, with its sound as a waveform, loudness, silences and peaks. Takes a minute or two. Free.",
    whenToUse: [
      "You want to see what you made before calling it done: does each cut work, is anything covered, is the text readable?",
      "Pass startSec and endSec to look closely at one part.",
      "It returns a reviewId. Call get_edit_review until it is ready.",
    ],
    inputSchema: z.object({
      projectId: projectField(),
      startSec: z.number().min(0).optional().describe("Only from here. Defaults to the start."),
      endSec: z.number().min(0).optional().describe("Only to here. Defaults to the end."),
      frames: z.number().int().min(4).max(48).optional().describe("How many frames to draw. Defaults to enough for each cut, 24 at most."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: true },
    approval: "none",
    runsOn: "server",
    // The pictures can only be shown over MCP.
    surfaces: ["mcp"],
  }),
  defineTool({
    name: "analyze_media",
    title: "Look at raw footage or music",
    category: "editor",
    summary: "Studies one file before you cut it: frames through it, where its shots change, its silences, its loudness, and the tempo and beats of music. Takes a minute or two. Free.",
    whenToUse: [
      "Before the first cut, for every clip and song you plan to use, so that you choose moments you have seen.",
      "Times in the answer are seconds of the file. Use them as sourceStartSec in edit_add_media.",
      "It returns a reviewId. Call get_edit_review until it is ready.",
    ],
    inputSchema: z.object({
      videoId: idField("A finished video from list_my_videos.").optional(),
      mediaKey: z.string().trim().min(1).max(200).optional().describe("Or the upload key of a video or audio file."),
      songId: idField("Or a song from list_songs.").optional(),
      frames: z.number().int().min(4).max(48).optional().describe("How many frames to draw. Defaults to 16."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: true },
    approval: "none",
    runsOn: "server",
    // The pictures can only be shown over MCP.
    surfaces: ["mcp"],
  }),
  defineTool({
    name: "read_editing_playbook",
    title: "Read the editing playbook",
    category: "editor",
    summary: "How to edit like a professional with these tools: every cut, transition, trim, speed change, sound and text option, when to use each one, and the exact call. Free.",
    whenToUse: [
      "Before you edit, and whenever you aren't sure which cut, length, sound level or order to use.",
      "No arguments: the list of chapters and topics. topics: full entries by id. chapter: a whole chapter. search: words such as j-cut, trailer, or music too loud.",
      "Recipes by kind of scene are in the chapters scenes and short-form. symptoms and sound-problems turn a complaint into a fix.",
    ],
    inputSchema: z.object({
      topics: z.array(z.string().trim().min(1).max(80)).max(12).optional().describe("Ids of entries to read in full, such as j-cut or dialogue-scene."),
      chapter: z.enum(PLAYBOOK_CHAPTER_IDS).optional().describe("A whole chapter."),
      search: z.string().trim().min(1).max(200).optional().describe("Plain words to look for."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "get_edit_review",
    title: "Read a review",
    category: "editor",
    summary: "The result of edit_review or analyze_media: the pictures, and the measurements of picture and sound. Free.",
    whenToUse: ["You started a review and need its result. If it isn't ready, wait about 15 seconds and ask again."],
    inputSchema: z.object({ reviewId: idField("The reviewId edit_review or analyze_media returned.") }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    // The pictures can only be shown over MCP.
    surfaces: ["mcp"],
  }),
];
