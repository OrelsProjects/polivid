import type { JobDetailRow, JobInputFields } from "./job-status";
import {
  formatPricePerSecond,
  generationModelBySlug,
  generationModelLabel,
  priceForResolution,
  type GenerationModel,
} from "./models";
import { isVideoTier, TIER_LABELS, videoModeById } from "./modes";
import { presetById } from "./presets";
import { formatClipSplit, isStitchedMode, planSegments } from "./segments";
import { backgroundById } from "./backgrounds";
import { CAPTIONS_MODEL } from "./captions";
import { describeEdit, EDIT_MODEL, isEditOp } from "./edit-ops";
import { isVoicedGraphicsJob } from "./graphics/options";
import { LOOP_MODEL, STILLS_MODEL, stillsUseDraft } from "./stills";
import { toolBySlug } from "./tool-catalog";
import { OFF_VOICE_ID, STUDIO_VOICE_ID } from "../voice/constants";
import { premadeVoiceById } from "../voice/premade";

const PROVIDERS: Record<string, string> = {
  openrouter: "OpenRouter",
  google: "Google",
  anthropic: "Anthropic",
  alibaba: "Alibaba",
  minimax: "MiniMax",
  bytedance: "ByteDance",
  "black-forest-labs": "Black Forest Labs",
};

const providerLabel = (model: GenerationModel | null, slug: string) => {
  if (model) return PROVIDERS[model.provider] ?? model.provider;
  const owner = slug.split("/")[0] ?? "";
  if (!owner || owner === slug) return "";
  return PROVIDERS[owner] ?? "";
};

const characterLabel = (id: string, name: string) => {
  if (!id || id === OFF_VOICE_ID) return "";
  if (id === STUDIO_VOICE_ID) return "Studio voice";
  return name.trim() || "Saved character";
};

const push = (rows: JobDetailRow[], group: JobDetailRow["group"], label: string, value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return;
  rows.push({ group, label, value: trimmed });
};

/** Tool and job settings shown from More info. Empty values are left out. */
export const jobDetailRows = (
  job: JobInputFields & { presetName?: string; characterName?: string },
): JobDetailRow[] => {
  const rows: JobDetailRow[] = [];
  const model = generationModelBySlug(job.model);
  push(rows, "Tool", "Name", model?.name ?? (job.model ? generationModelLabel(job.model) : ""));
  push(rows, "Tool", "Provider", providerLabel(model, job.model));
  if (model) {
    push(rows, "Tool", "About", model.summary);
    push(rows, "Tool", "Details", model.detail);
    push(rows, "Tool", "Resolution", job.resolution);
    const price = job.resolution ? priceForResolution(model, job.resolution) : undefined;
    if (typeof price === "number") push(rows, "Tool", "Price", formatPricePerSecond(price));
    push(rows, "Tool", "Audio", model.audio ? "Yes" : "No");
    const shortest = model.durations[0];
    const longest = model.durations.at(-1);
    if (shortest && longest) {
      push(rows, "Tool", "Clip length", shortest === longest ? `${shortest}s` : `${shortest}–${longest}s`);
    }
    push(rows, "Tool", "Model", model.slug);
    if (job.mode === "lyrics") push(rows, "Tool", "Song", "ElevenLabs Music");
  } else if (job.model === STILLS_MODEL) {
    push(rows, "Tool", "About", "One drawn picture for each part of the script, moved slowly by the camera, with a voice and captions.");
    push(rows, "Tool", "Pictures", stillsUseDraft(job.tier) ? "Draft quality" : "Final quality");
  } else if (job.model === EDIT_MODEL) {
    push(rows, "Tool", "About", "One plain change to an uploaded video. No model is involved.");
    if (isEditOp(job.op)) push(rows, "Tool", "Edit", describeEdit(job.op, job.opValue));
  } else if (job.model === CAPTIONS_MODEL) {
    push(rows, "Tool", "About", "The words in your video are transcribed, timed, and drawn into the picture.");
  } else if (job.model === LOOP_MODEL) {
    push(rows, "Tool", "About", "A voice reads the text over a looping background clip, with captions that follow the words.");
    push(rows, "Tool", "Background", job.backgroundKey ? "Your own clip" : (backgroundById(job.backgroundId)?.name ?? ""));
  } else if (isVoicedGraphicsJob(job)) {
    push(rows, "Tool", "About", "The voice comes first. Claude designs what is on screen, and each piece lands on the word it goes with.");
    push(rows, "Tool", "Voice from", job.mediaKey ? "Your recording" : "Your script, read word for word");
    push(rows, "Tool", "Model", job.model);
  } else if (job.model && job.model !== "editor") {
    push(rows, "Tool", "Model", job.model);
  }
  if (job.verbatim) push(rows, "This video", "Script", "Read word for word");
  push(rows, "This video", "Source link", job.sourceUrl);

  const mode = videoModeById(job.mode);
  const tool = toolBySlug(job.tool);
  if (tool && tool.slug !== job.mode) push(rows, "This video", "Made with", tool.title);
  if (mode) {
    push(rows, "This video", "Mode", mode.title);
    push(rows, "This video", "Mode details", mode.description);
  }
  if (isVideoTier(job.tier) && !isVoicedGraphicsJob(job)) push(rows, "This video", "Quality", TIER_LABELS[job.tier]);
  push(rows, "This video", "Format", job.format);
  if (job.length > 0) push(rows, "This video", "Length", `${job.length}s`);
  const preset = presetById(job.presetId);
  push(rows, "This video", "Style", preset?.name || job.presetName || "");
  if (preset?.tagline) push(rows, "This video", "Style notes", preset.tagline);
  push(rows, "This video", "Visual direction", job.visualDirection);
  push(rows, "This video", "Director", job.direction);
  push(rows, "This video", "Scene", job.scene);
  push(rows, "This video", "Character", characterLabel(job.characterId, job.characterName ?? ""));
  push(rows, "This video", "Voice", premadeVoiceById(job.voiceId)?.name ?? "");
  push(rows, "This video", "On-screen words", job.showText ? "Shown" : "Hidden");
  if (job.mode === "lyrics") {
    push(rows, "This video", "Singer lip-sync", job.referenceKeys.length > 0 ? "On" : "Off");
  }
  if (job.referenceKeys.length > 0) {
    const count = job.referenceKeys.length;
    push(rows, "This video", "Reference pictures", count === 1 ? "1 picture" : `${count} pictures`);
  }
  if (model && isStitchedMode(job.mode)) {
    const lengths =
      (job.mode === "prompt" || job.mode === "skit") && job.cuts.length > 1
        ? job.cuts.map((cut) => cut.seconds)
        : planSegments(job.length, model.durations, job.clips || undefined);
    push(rows, "This video", "Clips", formatClipSplit(lengths));
  }
  push(rows, "This video", "Prompt", job.prompt);
  return rows;
};
