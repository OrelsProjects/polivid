import { modeCanNarrate } from "@/lib/voice/constants";
import { isTalkingHeadMode } from "./models";
import {
  isDirectMode,
  modeAcceptsReferenceImages,
  modeAllowsStills,
  modeTakesDirectionPictures,
  type ModeUpload,
  type VideoMode,
} from "./modes";
import type { VideoFormat } from "./schema";
import type { CreateTool, FormSection } from "./tool-catalog";

/** What the main box asks for. */
export type InputKind = "prompt" | "script" | "lyrics";

export interface FormSpec {
  input: InputKind;
  sections: ReadonlySet<FormSection>;
  /** The file this mode needs before it can run. */
  uploadKind: Exclude<ModeUpload, "none"> | null;
  /** The upload can be left out: an avatar can use a character's picture, and a UGC product photo is optional. */
  uploadOptional: boolean;
  /** A step the person approves before anything is filmed. */
  planFirst: "shots" | "song" | null;
  /** Looks offered. Null means every look the engine allows. */
  presetIds: readonly string[] | null;
  /** The tool starts from a link, so the link field is open when the form loads. */
  linkFirst: boolean;
  /** False when the mode has nothing to write, such as a quick edit. */
  showPrompt: boolean;
  /** The tool makes one kind of edit, so only its setting is offered. */
  lockOp: boolean;
  /** The form films this shape without asking. UGC is made for phones, so it is always vertical. */
  fixedFormat: VideoFormat | null;
  /** The visual direction takes pictures (a product, a place, an outfit), in place of a separate upload. */
  directionPictures: boolean;
}

/**
 * Which parts of the create form a mode shows, narrowed by the tool on top of it.
 * The form reads this instead of testing mode ids in each section.
 */
export const formSpecFor = (mode: VideoMode | null, tool?: CreateTool | null): FormSpec => {
  const sections = new Set<FormSection>();
  if (mode?.id === "edit") {
    // A quick edit changes one thing about an upload. There is nothing to write, style, or voice.
    sections.add("op");
  } else if (mode?.engine === "swap") {
    // The video sets the moves, shape, and length. Only who appears and the quality are asked.
    sections.add("character");
    sections.add("tier");
  } else if (mode?.engine === "twin") {
    // The character's own clips are the picture and the script is said word for word over them, so
    // only who, which voice, the shape and the quality are asked. No look, no model, no direction.
    sections.add("format");
    sections.add("tier");
    sections.add("character");
  } else if (isDirectMode(mode?.id)) {
    // The prompt is sent as typed. Only what the model itself needs is asked: shape, length, and which model.
    sections.add("format");
    sections.add("length");
    sections.add("tier");
    sections.add("model");
  } else if (isTalkingHeadMode(mode?.id)) {
    // The script is said word for word to one picture, so it sets the length (the video runs as long
    // as the voice), and there are no shots, looks, or on-screen text. The direction says how they
    // move, and for UGC where they are and what is with them. UGC is always vertical, so its shape
    // isn't asked.
    if (mode?.id !== "ugc") sections.add("format");
    sections.add("visualDirection");
    sections.add("tier");
    sections.add("model");
    sections.add("character");
  } else if (mode?.id === "skit") {
    // The script sets the beats and the length. The look is how the character is drawn.
    sections.add("look");
    sections.add("format");
    sections.add("visualDirection");
    sections.add("tier");
    sections.add("character");
  } else if (mode?.engine === "compose") {
    // Captions and the like work on an upload as it is. Its shape and length come from the file.
  } else {
    sections.add("look");
    sections.add("format");
    sections.add("length");
    if (!mode || modeAcceptsReferenceImages(mode)) sections.add("references");
    if (mode?.id !== "lyrics" && mode?.id !== "captions") sections.add("showText");
    if (mode?.id !== "lyrics") sections.add("visualDirection");
    if (mode) sections.add("tier");
    if (!mode || mode.engine === "video") sections.add("model");
    if (modeCanNarrate(mode?.id)) sections.add("character");
    if (mode?.id !== "prompt" && mode?.id !== "lyrics") sections.add("improve");
    if (modeAllowsStills(mode)) sections.add("media");
    if (mode?.spokenScript) sections.add("verbatim");
    if (mode?.spokenScript) sections.add("link");
  }
  for (const hidden of tool?.hide ?? []) sections.delete(hidden);

  return {
    input: mode?.id === "lyrics" ? "lyrics" : mode?.id === "shorts" || isTalkingHeadMode(mode?.id) ? "script" : "prompt",
    sections,
    uploadKind: mode && mode.upload !== "none" ? mode.upload : null,
    uploadOptional: mode?.uploadOptional === true,
    planFirst: mode?.id === "lyrics" ? "song" : mode?.id === "prompt" ? "shots" : null,
    presetIds: tool?.presets ?? null,
    linkFirst: tool?.input === "link" && sections.has("link"),
    showPrompt: mode?.engine !== "compose",
    lockOp: tool?.lockOp === true,
    fixedFormat: mode?.id === "ugc" ? "9:16" : null,
    directionPictures: modeTakesDirectionPictures(mode),
  };
};
