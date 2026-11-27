/**
 * Ready-made presenters ("starters"): characters the owner made in the app and listed in
 * STARTER_CHARACTER_IDS, offered to everyone. Using one copies it into the person's own account.
 * This file holds the rules only, with no database or storage, so they can be tested directly.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Pictures copied with a presenter. A UGC ad uses up to four; the rest are spare angles. */
export const MAX_STARTER_PICTURES = 8;

/** Character ids from the setting, separated by commas or spaces. Anything that isn't an id is dropped. */
export const parseStarterIds = (raw: string | null | undefined) => [
  ...new Set(
    (raw ?? "")
      .split(/[\s,]+/)
      .map((id) => id.trim().toLowerCase())
      .filter((id) => UUID.test(id)),
  ),
];

type VoiceFields = { imageKey: string | null; providerVoiceId: string | null; voiceSource: string | null };

/**
 * A presenter needs a picture and a designed voice. A voice cloned from someone's recordings is
 * never offered to other people, whatever the setting says.
 */
export const isEligibleStarter = <T extends VoiceFields>(
  row: T,
): row is T & { imageKey: string; providerVoiceId: string; voiceSource: "designed" } =>
  Boolean(row.imageKey && row.providerVoiceId && row.voiceSource === "designed");

/** Rows in the order the setting lists them, so the owner decides who comes first. */
export const inListedOrder = <T extends { id: string }>(rows: readonly T[], ids: readonly string[]) =>
  ids.flatMap((id) => rows.filter((row) => row.id === id));

export type StarterPicture = { key: string; label: string; lookId: string | null; caption: string | null };

type MediaFields = { kind: string; key: string; label: string; lookId: string | null; caption: string | null };

/** The pictures to copy: the main one first, then the others in their saved order. Clips are left out. */
export const starterPictures = (row: { imageKey: string; media: readonly MediaFields[] }): StarterPicture[] => {
  const images = row.media.filter((item) => item.kind === "image");
  const main = images.find((item) => item.key === row.imageKey);
  const ordered: StarterPicture[] = [
    main
      ? { key: main.key, label: main.label, lookId: main.lookId, caption: main.caption }
      : { key: row.imageKey, label: "face", lookId: null, caption: null },
    ...images
      .filter((item) => item.key !== row.imageKey)
      .map((item) => ({ key: item.key, label: item.label, lookId: item.lookId, caption: item.caption })),
  ];
  const seen = new Set<string>();
  return ordered.filter((picture) => !seen.has(picture.key) && seen.add(picture.key)).slice(0, MAX_STARTER_PICTURES);
};
