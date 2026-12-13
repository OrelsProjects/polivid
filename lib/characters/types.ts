import type { CharacterLookItem, CharacterMediaItem } from "./media";
import type { TwinStatus } from "@/lib/twin/types";

export interface CharacterSummary {
  id: string;
  name: string;
  imageKey: string | null;
  imageUrl: string | null;
  imagePrompt: string | null;
  hasImage: boolean;
  /** The main picture is a Seedream still made without references, under 30 days old, so Seedance can film this face. */
  seedanceReady?: boolean;
  hasVoice: boolean;
  voiceSource: string | null;
  voiceDescription: string | null;
  /** The ready-made voice they speak with. Null for a recorded, designed, or missing voice. */
  premadeVoiceId?: string | null;
  sampleCount: number;
  description: string | null;
  personality: string | null;
  speakingStyle: string | null;
  /** The owner confirmed the person shown is them, or agreed to be shown. */
  consented: boolean;
  /** Whether this character can make a Twin Video from its own clips, and why not. */
  twin?: TwinStatus;
  media: CharacterMediaItem[];
  looks: CharacterLookItem[];
  createdAt: string;
  updatedAt: string;
}

/** A ready-made presenter anyone can use. Using one copies it into the person's own characters. */
export interface StarterSummary {
  id: string;
  name: string;
  description: string | null;
  voiceDescription: string | null;
  pictureUrl: string;
  /** This person's own copy, once they have added the presenter. */
  characterId: string | null;
}
