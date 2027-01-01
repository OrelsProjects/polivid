import { applyCaptionPreset, captionPresetById } from "@/lib/editor/caption-presets";
import {
  addTextEdit,
  addTrackEdit,
  audioEdit,
  cropEdit,
  crossfadeEdit,
  duplicateEdit,
  effectsEdit,
  imageMotionEdit,
  moveEdit,
  isCaption,
  removeCaptionsEdit,
  removeEdit,
  removeTrackEdit,
  reorderTrackEdit,
  separateSoundEdit,
  setFormatEdit,
  setVolumeEdit,
  splitEdit,
  styleCaptionsEdit,
  styleTextEdit,
  transformEdit,
  transitionEdit,
  trimEdit,
  updateTextEdit,
  updateTrackEdit,
  type TextPosition,
  type TextStyleInput,
  type TransitionEdge,
} from "@/lib/editor/coach-edits";
import { CROP_RATIOS, type CropRatio } from "@/lib/editor/crop";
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
  type AudioRole,
  type BlendMode,
  type Direction,
  type FitMode,
  type ImageMotionKind,
  type KeyColor,
  type LookId,
  type Movement,
  type TextAlign,
  type TextAnimationType,
  type TrackKind,
  type TransitionType,
} from "@/lib/editor/schema";
import type { BATCHABLE_EDITS, FileEdit } from "@/lib/tools/defs/edit";
import { VIDEO_FORMATS, type VideoFormat } from "@/lib/video/schema";
import { CUTTING_BUILDERS } from "./cutting-builders";
import { bool, EditInputError, num, oneOf, required, str, type EditPlan, type Row } from "./edit-input";

const position = (value: unknown) => oneOf<TextPosition>(["top", "center", "bottom"], value);

const animation = (value: unknown) => {
  if (!value || typeof value !== "object") return undefined;
  const row = value as Row;
  const type = oneOf<TextAnimationType>(TEXT_ANIMATIONS, row.type);
  return type ? { type, seconds: num(row.seconds) } : undefined;
};

const outline = (value: unknown): TextStyleInput["outline"] => {
  if (value === null) return null;
  if (!value || typeof value !== "object") return undefined;
  const row = value as Row;
  const width = num(row.width);
  return width ? { color: str(row.color) || "#000000", width } : null;
};

const textStyle = (row: Row): TextStyleInput => ({
  fontFamily: str(row.fontFamily) || undefined,
  fontSize: num(row.fontSize),
  fontWeight: num(row.fontWeight),
  color: str(row.color) || undefined,
  background: row.background === null ? null : typeof row.background === "string" ? row.background : undefined,
  align: oneOf<TextAlign>(TEXT_ALIGNS, row.align),
  position: position(row.position),
  animationIn: animation(row.animationIn),
  animationOut: animation(row.animationOut),
  uppercase: bool(row.uppercase),
  italic: bool(row.italic),
  letterSpacing: num(row.letterSpacing),
  outline: outline(row.outline),
  shadow: row.shadow === null ? null : typeof row.shadow === "string" ? row.shadow : undefined,
  radius: num(row.radius),
});

type BatchableEdit = Exclude<(typeof BATCHABLE_EDITS)[number], FileEdit>;

/** Turns tool arguments into a timeline edit. Throws EditInputError for arguments the agent can fix. */
export const EDIT_BUILDERS: Record<BatchableEdit, (row: Row) => EditPlan> = {
  edit_add_text: (row) => {
    const words = required(str(row.text), "Pass the words to show.");
    return {
      summary: `Added “${words}”.`,
      edit: (timeline) =>
        addTextEdit(timeline, { text: words, startSec: num(row.startSec), endSec: num(row.endSec), position: position(row.position) }),
    };
  },
  edit_update_text: (row) => {
    const itemId = required(str(row.itemId), "Pass the text clip id.");
    return {
      summary: "Updated the title.",
      edit: (timeline) => updateTextEdit(timeline, { itemId, text: str(row.text) || undefined, position: position(row.position) }),
    };
  },
  edit_trim: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return {
      summary: "Trimmed the clip.",
      edit: (timeline) => trimEdit(timeline, { itemId, startSec: num(row.startSec), endSec: num(row.endSec) }),
    };
  },
  edit_split: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id and where to split.");
    const atSec = num(row.atSec);
    if (atSec == null) throw new EditInputError("Pass the clip id and where to split.");
    return { summary: "Split the clip.", edit: (timeline) => splitEdit(timeline, { itemId, atSec }) };
  },
  edit_remove: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return { summary: "Removed the clip.", edit: (timeline) => removeEdit(timeline, { itemId, ripple: row.ripple === true }) };
  },
  edit_move: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    const startSec = num(row.startSec);
    const trackId = str(row.trackId) || undefined;
    if (startSec == null && !trackId) throw new EditInputError("Pass a new start, a track, or both.");
    return { summary: "Moved the clip.", edit: (timeline) => moveEdit(timeline, { itemId, startSec, trackId }) };
  },
  edit_set_volume: (row) => ({
    summary: "Updated the volume.",
    edit: (timeline) =>
      setVolumeEdit(timeline, {
        itemId: str(row.itemId) || undefined,
        trackId: str(row.trackId) || undefined,
        volume: num(row.volume),
        muted: bool(row.muted),
      }),
  }),
  edit_set_project: (row) => {
    const title = str(row.title) || undefined;
    const format = oneOf<VideoFormat>(VIDEO_FORMATS, row.format);
    if (!title && !format) throw new EditInputError("Pass a title, a format, or both.");
    return {
      summary: [title ? `Renamed to “${title}”` : "", format ? `Changed the frame to ${format}` : ""].filter(Boolean).join(". ") + ".",
      title,
      edit: (timeline) => (format ? setFormatEdit(timeline, format) : { timeline, changedItemIds: [] }),
    };
  },
  edit_add_track: (row) => {
    const kind = oneOf<TrackKind>(TRACK_KINDS, row.kind);
    if (!kind) throw new EditInputError("Pass kind: visual, text, or audio.");
    return { summary: `Added a ${kind} track.`, edit: (timeline) => addTrackEdit(timeline, { kind, name: str(row.name), index: num(row.index) }) };
  },
  edit_update_track: (row) => {
    const trackId = required(str(row.trackId), "Pass the track id.");
    return {
      summary: "Updated the track.",
      edit: (timeline) =>
        updateTrackEdit(timeline, { trackId, name: str(row.name) || undefined, muted: bool(row.muted), hidden: bool(row.hidden), locked: bool(row.locked) }),
    };
  },
  edit_remove_track: (row) => {
    const trackId = required(str(row.trackId), "Pass the track id.");
    return { summary: "Removed the track.", edit: (timeline) => removeTrackEdit(timeline, { trackId }) };
  },
  edit_reorder_track: (row) => {
    const trackId = required(str(row.trackId), "Pass the track id.");
    const index = num(row.index);
    if (index == null) throw new EditInputError("Pass the new index.");
    return { summary: "Reordered the tracks.", edit: (timeline) => reorderTrackEdit(timeline, { trackId, index }) };
  },
  edit_duplicate: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return {
      summary: "Duplicated the clip.",
      edit: (timeline) => duplicateEdit(timeline, { itemId, startSec: num(row.startSec), trackId: str(row.trackId) || undefined }),
    };
  },
  edit_crossfade: (row) => {
    const firstId = required(str(row.firstId), "Pass both clip ids.");
    const secondId = required(str(row.secondId), "Pass both clip ids.");
    return { summary: "Crossfaded the clips.", edit: (timeline) => crossfadeEdit(timeline, { firstId, secondId, seconds: num(row.seconds) }) };
  },
  edit_set_transition: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    const type = oneOf<TransitionType | "none">([...TRANSITION_TYPES, "none"], row.type);
    if (!type) throw new EditInputError("Pass a transition type, or none.");
    const edge = oneOf<TransitionEdge>(["in", "out", "both"], row.edge);
    return {
      summary: type === "none" ? "Removed the transition." : `Set a ${type} transition.`,
      edit: (timeline) => transitionEdit(timeline, { itemId, type, edge, seconds: num(row.seconds), direction: oneOf<Direction>(DIRECTIONS, row.direction) }),
    };
  },
  edit_set_transform: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return {
      summary: "Moved and resized the clip.",
      edit: (timeline) =>
        transformEdit(timeline, {
          itemId,
          x: num(row.x),
          y: num(row.y),
          scale: num(row.scale),
          rotation: num(row.rotation),
          fit: oneOf<FitMode>(FIT_MODES, row.fit),
          opacity: num(row.opacity),
          fillFrame: row.fillFrame === true,
        }),
    };
  },
  edit_style_text: (row) => {
    const itemIds = Array.isArray(row.itemIds) ? row.itemIds.map(str).filter(Boolean) : [];
    if (itemIds.length === 0) throw new EditInputError("Pass the text clip ids.");
    return { summary: "Restyled the text.", edit: (timeline) => styleTextEdit(timeline, { itemIds, ...textStyle(row) }) };
  },
  edit_style_captions: (row) => ({ summary: "Restyled the captions.", edit: (timeline) => styleCaptionsEdit(timeline, textStyle(row)) }),
  edit_remove_captions: () => ({ summary: "Removed the captions.", edit: (timeline) => removeCaptionsEdit(timeline) }),
  edit_caption_preset: (row) => {
    const presetId = required(str(row.presetId), "Pass a presetId.");
    if (!captionPresetById(presetId)) throw new EditInputError("That caption style doesn't exist.");
    return {
      summary: `Gave the captions the ${captionPresetById(presetId)!.name} look.`,
      edit: (timeline) => {
        const next = applyCaptionPreset(timeline, presetId);
        return { timeline: next, changedItemIds: next.tracks.flatMap((track) => track.items.filter(isCaption).map((item) => item.id)) };
      },
    };
  },
  edit_set_audio: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return {
      summary: "Updated the sound.",
      edit: (timeline) =>
        audioEdit(timeline, {
          itemId,
          volume: num(row.volume),
          fadeInSec: num(row.fadeInSec),
          fadeOutSec: num(row.fadeOutSec),
          role: oneOf<AudioRole>(AUDIO_ROLES, row.role),
        }),
    };
  },
  edit_separate_sound: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    return { summary: "Put the clip's sound on its own track.", edit: (timeline) => separateSoundEdit(timeline, { itemId }) };
  },
  edit_set_image_motion: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    const motion = oneOf<ImageMotionKind | "none">([...IMAGE_MOTIONS, "none"], row.motion);
    if (!motion) throw new EditInputError(`Pass motion: ${IMAGE_MOTIONS.join(", ")}, or none.`);
    return { summary: "Set the camera move.", edit: (timeline) => imageMotionEdit(timeline, { itemId, motion, amount: num(row.amount) }) };
  },
  edit_crop: (row) => {
    const itemId = required(str(row.itemId), "Pass the clip id.");
    const ratio = oneOf<CropRatio>(CROP_RATIOS, row.ratio);
    const rect = Object.fromEntries(
      (["x", "y", "width", "height"] as const).flatMap((side) => {
        const value = num(row[side]);
        return value == null ? [] : [[side === "width" ? "w" : side === "height" ? "h" : side, value]];
      }),
    );
    const boxed = Object.keys(rect).length > 0;
    const fit = oneOf<FitMode>(FIT_MODES, row.fit);
    const reset = row.reset === true;
    if (ratio && boxed) throw new EditInputError("Pass a ratio or a box, not both.");
    if (!ratio && !boxed && !fit && !reset) throw new EditInputError("Pass a ratio, a box (x, y, width, height), fit, or reset.");
    const width = num(row.mediaWidth);
    const height = num(row.mediaHeight);
    return {
      summary: reset ? "Removed the crop." : ratio ? `Cropped the clip to ${ratio}.` : boxed ? "Cropped the clip." : "Changed how the clip fits the frame.",
      edit: (timeline) =>
        cropEdit(timeline, { itemId, ratio, rect: boxed ? rect : undefined, fit, reset, media: width && height ? { width, height } : undefined }),
    };
  },
  edit_set_effects: (row) => {
    const itemIds = Array.isArray(row.itemIds) ? row.itemIds.map(str).filter(Boolean) : undefined;
    if (itemIds && itemIds.length === 0) throw new EditInputError("Pass clip ids, or leave itemIds out for every clip.");
    const level = (value: unknown, least: number) => {
      const given = num(value);
      return given == null ? undefined : Math.max(least, Math.min(100, given));
    };
    const effects = {
      look: oneOf<LookId | "none">([...LOOK_IDS, "none"], row.look),
      brightness: level(row.brightness, -100),
      contrast: level(row.contrast, -100),
      saturation: level(row.saturation, -100),
      warmth: level(row.warmth, -100),
      tint: level(row.tint, -100),
      shadows: level(row.shadows, -100),
      highlights: level(row.highlights, -100),
      fade: level(row.fade, 0),
      blur: level(row.blur, 0),
      vignette: level(row.vignette, 0),
      mirror: bool(row.mirror),
      movement: oneOf<Movement | "none">([...MOVEMENTS, "none"], row.movement),
      key: oneOf<KeyColor | "none">([...KEY_COLORS, "none"], row.key),
      keyStrength: level(row.keyStrength, 0),
    };
    const blend = oneOf<BlendMode | "normal">([...BLEND_MODES, "normal"], row.blend);
    const reset = row.reset === true;
    const changed = Object.entries({ ...effects, blend }).filter(([, value]) => value !== undefined);
    if (changed.length === 0 && !reset) throw new EditInputError("Pass at least one effect, or reset.");
    return {
      summary: changed.length === 0 ? "Removed the effects." : `Changed the effects: ${changed.map(([name, value]) => `${name} ${String(value)}`).join(", ")}.`,
      edit: (timeline) => effectsEdit(timeline, { itemIds, reset, effects, blend }),
    };
  },
  ...CUTTING_BUILDERS,
};

/** "$2" is the first clip op 2 made or changed, "$2.3" its third, "$2.last" its last. */
const REFERENCE = /^\$(\d+)(?:\.(\d+|last))?$/;

const withReferences = (value: unknown, made: readonly string[][]): unknown => {
  if (Array.isArray(value)) return value.map((entry) => withReferences(entry, made));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, entry]) => [name, withReferences(entry, made)]));
  const found = typeof value === "string" ? value.match(REFERENCE) : null;
  if (!found) return value;
  const clips = made[Number(found[1]) - 1];
  const id = found[2] === "last" ? clips?.at(-1) : clips?.[Number(found[2] ?? 1) - 1];
  if (!id) throw new EditInputError(`${String(value)} points at a clip that no earlier op made or changed.`);
  return id;
};

export type BatchOp =
  | { tool: BatchableEdit; args: Row }
  /** An edit that places a file, with the file already found. */
  | { tool: FileEdit; args: Row; build: (args: Row) => EditPlan };

const planOf = (op: BatchOp, args: Row) => ("build" in op ? op.build(args) : EDIT_BUILDERS[op.tool](args));

/**
 * Several edits as one. Each runs on the timeline the one before it left, so an op can use a clip that
 * an earlier op made, by its place in the list.
 */
export const batchPlan = (ops: readonly BatchOp[]): EditPlan => {
  // Built once up front, so arguments that can't work are turned down before anything runs.
  const plans = ops.map((op, index) => inOp(index, op.tool, () => planOf(op, op.args)));
  return {
    summary: plans.map((plan) => plan.summary).join(" "),
    title: plans.reduce<string | undefined>((title, plan) => plan.title ?? title, undefined),
    edit: (timeline) => {
      let next = timeline;
      const made: string[][] = [];
      const notes: string[] = [];
      for (const [index, op] of ops.entries()) {
        const change = inOp(index, op.tool, () => planOf(op, withReferences(op.args, made) as Row).edit(next));
        next = change.timeline;
        made.push(change.changedItemIds);
        if (change.note) notes.push(`${index + 1}. ${change.note}`);
      }
      return { timeline: next, changedItemIds: [...new Set(made.flat())], note: notes.join(" ") || undefined };
    },
  };
};

/** Says which op of the list went wrong. */
const inOp = <T>(index: number, tool: string, work: () => T): T => {
  try {
    return work();
  } catch (error) {
    throw new EditInputError(`Op ${index + 1} (${tool}): ${error instanceof Error ? error.message : "it failed."}`);
  }
};

export { EditInputError, type EditPlan };
