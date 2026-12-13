/**
 * Twin Video: a character's own filmed clips, lip-synced to a new script in their own voice.
 * Shapes shared by the clip check, the planner, the worker, and the Characters page. Pure.
 */

/** Bumped when the check measures something new, so old results are run again. */
export const TWIN_CHECK_VERSION = 1;

/** The first and last half second of a clip are skipped: people settle in and reach for the camera there. */
export const TWIN_EDGE_SECONDS = 0.5;

/** Seconds two stretches overlap where they are joined. */
export const TWIN_CROSSFADE_SECONDS = 0.25;

/** Share of sampled frames that must show the face. */
export const TWIN_MIN_FACE_RATIO = 0.95;

/** The short side of a clip, in pixels. */
export const TWIN_MIN_SHORT_SIDE = 1080;

/** sync.so's Hobbyist plan caps a generation at a minute. Longer scripts need a bigger plan. */
export const TWIN_MAX_SECONDS = 60;

/** SFace cosine similarity at or above which two faces are the same person. OpenCV suggests 0.363. */
export const TWIN_FACE_MATCH = 0.4;

export interface TwinNote {
  message: string;
  /** Seconds into the clip, when the note is about one moment. */
  at?: number;
}

/** A face box, as fractions of the frame: centre x and y, width and height. */
export interface TwinFaceBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

export interface TwinClipCheck {
  version: number;
  /** passed: usable for Twin Video. rejected: has a problem that must be fixed. */
  status: "passed" | "rejected";
  /** 0 to 100. */
  score: number;
  /** What stops the clip from being used. */
  problems: TwinNote[];
  /** What would make it better. */
  fixes: TwinNote[];
  /** Display size, after rotation. */
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  usableStart: number;
  usableEnd: number;
  /** Moments between sentences where the person is still: the only places a stretch may start, end, or turn around. */
  pauses: number[];
  faceRatio: number;
  /** The usual position of the face. */
  face: TwinFaceBox | null;
  /** Whether this clip shows the person who recorded the consent statement. Unset until they have. */
  matchesOwner?: boolean;
  checkedAt: string;
}

/** What the Characters page shows: the check without the face embedding. */
export type TwinClipReport = TwinClipCheck;

export type TwinCheckState = "pending" | "running" | "done" | "failed";
export type TwinConsentState = "pending" | "running" | "verified" | "rejected";

export interface TwinStatus {
  /** The owner recorded the statement and the face matched. */
  verified: boolean;
  consentState: TwinConsentState | null;
  /** Why the statement was turned down, or what is still being checked. */
  consentNote: string | null;
  /** Clips that passed and show the verified person. */
  usableClips: number;
  /** Seconds of footage in those clips, between their usable start and end. */
  usableSeconds: number;
  /** Twin Video can be made with this character now. */
  ready: boolean;
  /** Why it can't, in a sentence the Create page can show. */
  blocker: string | null;
}

/** The sentence a person says on camera to verify a character is them. */
export const twinConsentStatement = (name: string) =>
  `I'm ${name.trim() || "the person in these clips"}. These clips are of me, and I agree to PoliVid making videos of me with my face and my voice.`;

export const isTwinClipCheck = (value: unknown): value is TwinClipCheck => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const check = value as Record<string, unknown>;
  return (
    (check.status === "passed" || check.status === "rejected") &&
    typeof check.score === "number" &&
    Array.isArray(check.problems) &&
    Array.isArray(check.fixes) &&
    Array.isArray(check.pauses) &&
    typeof check.usableStart === "number" &&
    typeof check.usableEnd === "number"
  );
};

/** The stored check without fields the browser should not see. */
export const twinClipReport = (stored: unknown): TwinClipReport | null => {
  if (!isTwinClipCheck(stored)) return null;
  const report: TwinClipCheck & { embedding?: unknown } = { ...(stored as TwinClipCheck & { embedding?: unknown }) };
  delete report.embedding;
  return report;
};

/** A clip Twin Video may film from. */
export const isUsableTwinClip = (check: TwinClipCheck | null | undefined, verified: boolean) =>
  Boolean(check && check.status === "passed" && (!verified || check.matchesOwner === true));

/**
 * Whether a character can make a Twin Video, and why not. Pure, so the Create page, the API,
 * and the worker give the same answer.
 */
export const twinStatusFor = (input: {
  verifiedAt: Date | string | null | undefined;
  consentState: string | null | undefined;
  consentNote: string | null | undefined;
  clips: readonly { check: unknown; checkState?: string | null }[];
}): TwinStatus => {
  const verified = Boolean(input.verifiedAt);
  const checks = input.clips.map((clip) => (isTwinClipCheck(clip.check) ? clip.check : null));
  const usable = checks.filter((check): check is TwinClipCheck => isUsableTwinClip(check, verified));
  const usableSeconds = usable.reduce((sum, check) => sum + Math.max(0, check.usableEnd - check.usableStart), 0);
  const consentState = isConsentState(input.consentState) ? input.consentState : null;
  const checking = input.clips.some((clip) => clip.checkState === "pending" || clip.checkState === "running");
  let blocker: string | null = null;
  if (input.clips.length === 0) blocker = "Add a video of yourself to unlock Twin Video.";
  else if (!checks.some((check) => check?.status === "passed")) {
    blocker = checking
      ? "Your clips are being checked. Twin Video unlocks when one passes."
      : "None of your clips passed the check yet. Add a video of yourself that passes to unlock Twin Video.";
  } else if (!verified) {
    blocker =
      consentState === "pending" || consentState === "running"
        ? "Your statement is being checked against your clips."
        : "Record the short statement on the Characters page to confirm these clips are you.";
  } else if (usable.length === 0) blocker = "None of the clips that passed show the person who recorded the statement.";
  return {
    verified,
    consentState,
    consentNote: input.consentNote ?? null,
    usableClips: usable.length,
    usableSeconds: Math.round(usableSeconds * 10) / 10,
    ready: blocker === null,
    blocker,
  };
};

const isConsentState = (value: unknown): value is TwinConsentState =>
  value === "pending" || value === "running" || value === "verified" || value === "rejected";

/** 0:07, 1:02. */
export const clipTime = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
