import { capabilityById, defaultImageCapability } from "@/lib/production/capabilities";
import type { VideoFormat } from "@/lib/video/schema";

/** The image models a person or agent can pick. "default" keeps today's choice per tool. */
export const IMAGE_MODEL_IDS = ["default", "seedream-5-5", "seedream-5-0-lite"] as const;
export type ImageModelId = (typeof IMAGE_MODEL_IDS)[number];

export interface ImageModel {
  id: Exclude<ImageModelId, "default">;
  name: string;
  /** The capability in the production registry, which carries the provider slug and price. */
  capabilityId: string;
  summary: string;
  /** Credits per picture. Every picture costs one credit today. */
  credits: number;
  formats: readonly VideoFormat[];
  /** Most reference pictures the provider takes in one request. */
  maxReferences: number;
  /** The tier sent as `resolution`. */
  resolution: string;
  /** Seedance takes a face in an input picture only when the picture came from this model, unmodified. */
  seedanceSafe: boolean;
}

export const IMAGE_MODELS: readonly ImageModel[] = [
  {
    id: "seedream-5-5",
    name: "Seedream 5.5",
    capabilityId: "image-seedream-5-5",
    summary: "ByteDance's image model. Use it for any still with a face that Seedance will film.",
    credits: 1,
    formats: ["9:16", "16:9", "1:1"],
    maxReferences: 10,
    resolution: "2K",
    seedanceSafe: true,
  },
  {
    id: "seedream-5-0-lite",
    name: "Seedream 5.0 Lite",
    capabilityId: "image-seedream-5-0-lite",
    summary: "Cheaper Seedream. Seedance also takes its faces.",
    credits: 1,
    formats: ["9:16", "16:9", "1:1"],
    maxReferences: 14,
    resolution: "2K",
    seedanceSafe: true,
  },
];

export const SEEDANCE_STILL_MODEL: ImageModel["id"] = "seedream-5-5";

export const imageModelById = (id: string | undefined | null) => IMAGE_MODELS.find((model) => model.id === id) ?? null;

/** The image model a capability slug belongs to, or null for the default models. */
export const imageModelBySlug = (slug: string) =>
  IMAGE_MODELS.find((model) => capabilityById(model.capabilityId)?.modelId === slug) ?? null;

/**
 * The provider slug for a request. A picked model wins. Without one the tool's own default stays:
 * the final model, or the draft model for storyboard frames.
 */
export const imageSlugFor = (model: string | undefined, draft = false) => {
  const picked = imageModelById(model);
  if (picked) return capabilityById(picked.capabilityId)!.modelId;
  return defaultImageCapability(!draft).modelId;
};

/** The short name saved as a picture's generator, such as "seedream-5-5" or "gpt-image-2.5-sunburst". */
export const generatorName = (slug: string) => imageModelBySlug(slug)?.id ?? slug.split("/").pop() ?? slug;
