import { CAPTION_CATEGORIES, CAPTION_PRESETS } from "@/lib/editor/caption-presets";
import { LAYOUT_STYLES } from "@/lib/video/layout/styles";
import { VIDEO_FORMATS } from "@/lib/video/schema";
import { SKIT_LOOK_CHOICES, type SkitLook } from "@/lib/video/skit";
import { PARTNER_VIDEO_KINDS } from "./video-request";

type Kind = (typeof PARTNER_VIDEO_KINDS)[number];

/**
 * What each kind is, in words a partner can show as is. `character` says whether one must be
 * picked; `finish` lists what a finish may carry for that kind.
 */
const KINDS: Record<Kind, { title: string; description: string; character: "required" | "optional" | "none"; finish: readonly ("style" | "captions")[] }> = {
  ugc: {
    title: "UGC",
    description: "A character talks to camera like a creator, lip-synced to their voice. A product photo is optional.",
    character: "required",
    finish: ["style", "captions"],
  },
  avatar: {
    title: "Talking avatar",
    description: "A character, or a photo, says the script to camera, lip-synced to the voice.",
    character: "optional",
    finish: ["style", "captions"],
  },
  skit: {
    title: "Skit",
    description: "A character acts the script out, one shot per beat, in their own voice.",
    character: "required",
    finish: ["captions"],
  },
  faceless: {
    title: "Faceless video",
    description: "The script is read word for word over drawn, slowly moving pictures.",
    character: "optional",
    finish: [],
  },
  captions: {
    title: "Captions",
    description: "Captions drawn into an uploaded video, timed to the words as they are spoken.",
    character: "none",
    finish: [],
  },
};

const SKIT_LOOK_LABELS: Record<SkitLook, { label: string; description: string }> = {
  auto: { label: "Auto", description: "A photo is drawn as a retro cartoon. A character that is already drawn keeps its look." },
  own: { label: "As they are", description: "Every shot is filmed from the character's own pictures, photo or drawing." },
  "retro-cartoon": { label: "Retro cartoon", description: "Drawn as a retro cartoon." },
  pixar: { label: "Rounded 3D", description: "Drawn as a rounded 3D character." },
  claymation: { label: "Claymation", description: "Drawn as a clay figure." },
  "pixel-art": { label: "Pixel art", description: "Drawn as pixel art." },
  "ultra-realism": { label: "Ultra realism", description: "Drawn photoreal." },
};

const TIERS = [
  { id: "low", label: "Draft", description: "Quickest and cheapest." },
  { id: "pro", label: "Standard", description: "The default: better motion and detail." },
  { id: "ultra", label: "Best", description: "The sharpest picture." },
] as const;

/**
 * Everything a partner needs to build its own video form: the kinds, shapes, quality levels and
 * skit looks it can send, and the styles and caption looks a finish or a re-edit can use.
 * No model or provider names.
 */
export const partnerVideoOptions = () => ({
  kinds: PARTNER_VIDEO_KINDS.map((id) => ({ id, ...KINDS[id], finish: [...KINDS[id].finish] })),
  formats: [...VIDEO_FORMATS],
  tiers: TIERS.map((tier) => ({ ...tier })),
  skitLooks: SKIT_LOOK_CHOICES.map((id) => ({ id, ...SKIT_LOOK_LABELS[id] })),
  styles: LAYOUT_STYLES.map((style) => ({
    id: style.id,
    title: style.title,
    description: style.description,
    avatar: style.avatar,
    needs: [...(style.needs ?? [])],
  })),
  captionStyles: CAPTION_PRESETS.map((preset) => ({
    id: preset.id,
    label: preset.name,
    categories: preset.categories.map((id) => CAPTION_CATEGORIES.find((category) => category.id === id)?.label ?? id),
  })),
});
