import type { PlaybookChapter } from "../types";

export const STRUCTURE: PlaybookChapter = {
  id: "structure",
  title: "Story and structure",
  intro: "The same shape works for 30 seconds and for two hours: a question, a struggle, an answer.",
  entries: [
    {
      id: "story-template",
      title: "A shape for any video",
      also: ["hook, setup, payoff", "story structure"],
      level: "basic",
      what: "Five parts. Fill them before you cut.",
      table: {
        head: ["Part", "30 s", "60 s", "3 min", "Test"],
        rows: [
          ["Hook", "0 to 3", "0 to 5", "0 to 12", "Is there an open question?"],
          ["Setup", "3 to 8", "5 to 15", "12 to 45", "Who, where, what do they want?"],
          ["Escalation", "8 to 19", "15 to 38", "45 to 1:55", "Does each beat cost more?"],
          ["Turn", "19 to 23", "38 to 45", "1:55 to 2:15", "Does something flip?"],
          ["Payoff", "23 to 30", "45 to 60", "2:15 to 3:00", "Is the hook answered?"],
        ],
      },
      how: [
        "Join beats with \"but\" or \"so\". If all you can say is \"and then\", one of them may be spare.",
        "If two beats can swap places and nothing is lost, drop one.",
        "Mark the parts on the timeline, and check the cut against them.",
      ],
      calls: [{ tool: "edit_set_markers", args: { add: [{ atSec: 0, label: "Hook" }, { atSec: 3, label: "Setup" }, { atSec: 8, label: "Escalation" }, { atSec: 19, label: "Turn" }, { atSec: 23, label: "Payoff" }] } }],
      basis: "Habit for short video. In feature films, four nearly equal quarters and a short epilogue were measured.",
      related: ["late-in-early-out", "hooks", "intensity-map"],
    },
    {
      id: "late-in-early-out",
      title: "Come in late, leave early",
      level: "basic",
      what: "Start a scene as close to its point as you can, and get out on its strongest line, look or question.",
      how: [
        "Take away the first shot or line. If the scene still makes sense, leave it out, and try the next one.",
        "End before the reply that closes the matter.",
      ],
      avoid: "Endings and grief, which need room.",
      calls: [{ tool: "edit_cut_range", args: { ranges: [{ startSec: 0, endSec: 1.8 }] } }],
      related: ["elliptical-cut", "slow-or-tiring"],
    },
    {
      id: "opening-scene",
      title: "Openings and cold opens",
      level: "basic",
      what: "An opening states the world or the question in one image. A cold open starts in the middle of trouble, and leaves before the answer.",
      mistakes: ["Logo, landscape, slow title, and only then the story."],
      how: ["Pick the strongest moment in the footage. Could the video start there?", "Copy it, if the payoff needs it again later."],
      calls: [
        { tool: "edit_duplicate", args: { itemId: "BEST" } },
        { tool: "edit_reorder_shots", args: { itemIds: ["BEST-COPY", "A", "B", "BEST", "C"] } },
      ],
      related: ["hooks", "story-template"],
    },
    {
      id: "ending-scene",
      title: "Endings",
      level: "basic",
      what: "Answer the question from the opening. Then stop.",
      how: [
        "Repeat the first image, changed.",
        "Make the last two or three shots longer.",
        "Hold the last image 1 to 2 s longer than feels comfortable, then cut.",
      ],
      mistakes: ["Several endings in a row.", "New information in the last beat.", "Fading out because no last image was chosen."],
      related: ["freeze-frame", "cut-to-black", "music-endings", "loop-ending"],
    },
    {
      id: "scene-joins",
      title: "Joining two scenes",
      level: "basic",
      what: "The last shot of one scene and the first of the next should differ in at least one clear way: size, loudness, speed or light.",
      how: ["Try these in order: plain cut, the next sound early, a match, and only then an effect."],
      calls: [{ tool: "edit_make_cut", args: { firstId: "A", secondId: "B", kind: "j", seconds: 1 } }],
      related: ["which-transition", "j-cut", "match-cut", "intensity-map"],
    },
  ],
};
