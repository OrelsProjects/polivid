import { z } from "zod";
import { defineTool } from "@/lib/tools/define";
import { idField } from "@/lib/tools/fields";

const none = z.object({}).describe("No input.");

export const libraryTools = [
  defineTool({
    name: "list_characters",
    title: "List characters",
    category: "library",
    summary: "List saved characters plus studio and off.",
    whenToUse: [
      "You need a characterId for a video, a production, a song, or a new character's voice.",
      "The person asks who they can put on screen or which voices they have.",
    ],
    avoidWhen: ["You already have the character id from an attached-character note. Use that id."],
    inputSchema: none,
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "Who can narrate this?", input: {} }],
  }),
  defineTool({
    name: "list_presets",
    title: "List presets",
    category: "library",
    summary: "List visual presets the person can apply to a video.",
    whenToUse: [
      "You need a real preset id before making a video or saving a look.",
      "The person asks what styles exist, including looks they saved.",
    ],
    avoidWhen: ["You only need one recommendation. Use suggest_preset."],
    inputSchema: z.object({
      engine: z
        .enum(["footage", "motion", "both"])
        .optional()
        .default("footage")
        .describe("Which preset list. footage for filmed clips, motion for motion graphics, both for everything. Defaults to footage."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "What looks can I use?", input: { engine: "footage" } }],
  }),
  defineTool({
    name: "suggest_preset",
    title: "Suggest a preset",
    category: "library",
    summary: "Recommend one visual preset from a short brief.",
    whenToUse: [
      "The person described a look and you should pick one preset instead of listing them all.",
      "Then stop. The person confirms or switches the look on the card. Do not generate pictures in that turn.",
    ],
    avoidWhen: [
      "They already named a preset, or the video is captions. Captions ignore presets.",
      "They asked you to run wild or to just make it. Pass a preset id on the make_* tool.",
    ],
    inputSchema: z.object({
      brief: z.string().trim().min(3).describe("What the video should look and feel like."),
      engine: z
        .enum(["footage", "motion"])
        .optional()
        .default("footage")
        .describe("footage for filmed clips, motion for motion graphics. Defaults to footage."),
    }),
    effects: { readOnly: false, spendsCredits: false, destructive: false, longRunning: true },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "Make it feel like a Pixar short.", input: { brief: "Warm 3D animated short", engine: "footage" } }],
  }),
  defineTool({
    name: "list_my_videos",
    title: "List videos",
    category: "library",
    summary: "List the person's generated videos and active jobs.",
    whenToUse: [
      "They ask what they have made, or you need a video id before opening, retrying, or editing one.",
    ],
    inputSchema: none,
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "What videos do I have?", input: {} }],
  }),
  defineTool({
    name: "get_video",
    title: "Read a video",
    category: "library",
    summary: "Read one video, finished or still being made: status, current step, progress, clips, and what to do next.",
    whenToUse: [
      "You have a video id and need its prompt, status, format, or error before acting on it.",
      "A make_* tool returned a jobId: poll this until ready is true or the status is failed.",
    ],
    inputSchema: z.object({
      videoId: idField("Job id from a make_* tool, an id from list_my_videos, or one from a link the person pasted."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "get_video_last_frame",
    title: "Get a video's last frame",
    category: "library",
    summary: "Save the exact final frame of a finished video as a picture and get its key, so the next video can start where this one ends.",
    whenToUse: [
      "They want a follow-up that carries on from a video with no jump. Pass the imageKey to make_image_video as mediaKey, with the same format.",
      "You need to see how a video ends before writing the next shot. Over MCP the picture comes back with the result.",
      "The frame is what the viewer sees, burned-in captions included. Seedance refuses one that shows a lifelike face; film that on another model.",
    ],
    avoidWhen: [
      "They are adding a shot to an edit timeline. edit_add_shot already starts on its last frame.",
      "The video is still being made. Wait until get_video says ready.",
    ],
    inputSchema: z.object({
      videoId: idField("The finished video: an id from list_my_videos, or the jobId it was made with."),
    }),
    effects: { readOnly: false, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "Make the next scene start where this one stops.", input: { videoId: "3f0c8a52-6a1e-4f7b-9c55-0d1f2e3a4b5c" } }],
  }),
  defineTool({
    name: "list_my_productions",
    title: "List productions",
    category: "library",
    summary: "List staged productions.",
    whenToUse: ["They ask about a multi-scene film, or you need a production id."],
    avoidWhen: ["They mean a short Create video. Use list_my_videos."],
    inputSchema: none,
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "get_production",
    title: "Read a production",
    category: "library",
    summary: "Read one staged production: status, scenes, every shot and sound segment with ids and seconds, planning hints, steps, and versions.",
    whenToUse: [
      "You have a production id and need its stage, status, or error before answering or approving it.",
      "Before editing the plan or refilming a shot, to get shot and audio ids.",
      "To find a stepId for retry_production or a versionId for restore_version.",
    ],
    inputSchema: z.object({
      productionId: idField("Id from list_my_productions."),
    }),
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
  defineTool({
    name: "list_uploads",
    title: "List uploads",
    category: "library",
    summary: "List pictures, audio, and video the person has uploaded.",
    whenToUse: [
      "A make tool needs a file and they did not attach one in this chat.",
      "They say to use a photo, song, or clip they uploaded earlier.",
    ],
    avoidWhen: ["They attached the file in this chat. Use that key."],
    inputSchema: none,
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
    examples: [{ request: "Use the song I uploaded yesterday.", input: {} }],
  }),
  defineTool({
    name: "list_songs",
    title: "List songs",
    category: "library",
    summary: "List song takes already composed for this person, each with a listenUrl that plays it in any browser for 24 hours.",
    whenToUse: ["A lyrics video should reuse a song instead of composing a new one. Pass the id as songId."],
    avoidWhen: ["No take fits the lyrics. Use compose_song."],
    inputSchema: none,
    effects: { readOnly: true, spendsCredits: false, destructive: false, longRunning: false },
    approval: "none",
    runsOn: "server",
    surfaces: ["coach", "mcp"],
  }),
];
