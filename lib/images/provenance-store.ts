import "server-only";
import { MAX_IMAGE_PROMPT } from "@/lib/characters/constants";
import { db } from "@/lib/db";
import { getUpload } from "@/lib/storage/s3";
import { savedGenerator, seedanceVerdict, sha256Hex, type SeedanceVerdict } from "./provenance";

/** Records where a picture we just saved came from, hashed from the exact bytes stored. */
export const recordProvenance = async (input: {
  key: string;
  userId: string;
  generator: string;
  /** Other pictures were sent along with the prompt. */
  fromReferences?: boolean;
  bytes: Uint8Array;
  prompt?: string;
}) => {
  const data = {
    userId: input.userId,
    generator: savedGenerator(input.generator, input.fromReferences === true),
    sha256: sha256Hex(input.bytes),
    prompt: input.prompt?.slice(0, MAX_IMAGE_PROMPT) ?? null,
  };
  try {
    await db.imageProvenance.upsert({ where: { key: input.key }, create: { key: input.key, ...data }, update: data });
  } catch (error) {
    // A missing record only means Seedance won't take this picture later. It never fails the picture.
    console.error(`Could not record where ${input.key} came from.`, error);
  }
};

export const provenanceFor = (userId: string, key: string) =>
  db.imageProvenance.findFirst({ where: { key, userId } });

export const provenanceForKeys = async (userId: string, keys: readonly string[]) => {
  if (keys.length === 0) return new Map<string, Awaited<ReturnType<typeof provenanceFor>>>();
  const rows = await db.imageProvenance.findMany({ where: { userId, key: { in: [...new Set(keys)] } } });
  return new Map(rows.map((row) => [row.key, row]));
};

/**
 * Whether Seedance takes this upload as a face. Pass the bytes that will be sent when they are
 * already read, so the hash is checked on exactly what goes out.
 */
export const checkSeedancePicture = async (
  userId: string,
  key: string,
  bytes?: Uint8Array,
): Promise<SeedanceVerdict & { prompt: string | null }> => {
  const record = await provenanceFor(userId, key);
  const sent = bytes ?? (record ? (await getUpload(key)).bytes : new Uint8Array());
  return { ...seedanceVerdict(record, sent), prompt: record?.prompt ?? null };
};
