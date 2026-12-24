import { z } from "zod";
import { auth } from "@/auth";
import { hasS3Config, putUpload, UPLOAD_TYPES, uploadObjectKey } from "@/lib/storage/s3";
import { MAX_MEDIA_BYTES, MAX_UPLOAD_PARTS, UPLOAD_PART_BYTES, uploadPartCount, uploadSizeProblem } from "@/lib/uploads/limits";
import { deleteUploadParts, joinUploadParts, saveUploadPart } from "@/lib/uploads/parts";

export const maxDuration = 60;

const Part = z.object({ uploadId: z.uuid(), part: z.coerce.number().int().min(0).max(MAX_UPLOAD_PARTS - 1) });

const Finish = z.object({
  uploadId: z.uuid(),
  name: z.string().trim().max(300).default("That file"),
  type: z.string().max(100),
  size: z.number().int().min(1).max(MAX_MEDIA_BYTES),
});

const signedInUser = async () => (await auth())?.user?.id;
const signIn = () => Response.json({ error: "Sign in to upload a file." }, { status: 401 });
const notConfigured = () => Response.json({ error: "Uploads are not configured yet." }, { status: 503 });

/** Takes one piece of a file that is too big for a single request. */
export async function PUT(request: Request) {
  const userId = await signedInUser();
  if (!userId) return signIn();
  if (!hasS3Config()) return notConfigured();
  const parsed = Part.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return Response.json({ error: "Couldn't upload that file. Try again." }, { status: 400 });
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > UPLOAD_PART_BYTES) {
      return Response.json({ error: "Couldn't upload that file. Try again." }, { status: 400 });
    }
    await saveUploadPart(userId, parsed.data.uploadId, parsed.data.part, bytes);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Could not store an upload piece", error);
    return Response.json({ error: "Couldn't save that file. Try again." }, { status: 500 });
  }
}

/** Joins the pieces into one upload, stored the same way as a file sent in one request. */
export async function POST(request: Request) {
  const userId = await signedInUser();
  if (!userId) return signIn();
  if (!hasS3Config()) return notConfigured();
  const parsed = Finish.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Couldn't upload that file. Try again." }, { status: 400 });
  const { uploadId, name, type, size } = parsed.data;
  const parts = uploadPartCount(size);
  try {
    const ext = UPLOAD_TYPES[type];
    const problem = ext ? uploadSizeProblem({ name, type, size }) : "Use JPEG, PNG, WebP, MP3, WAV, M4A, MP4, MOV, or WebM.";
    if (problem) return Response.json({ error: problem }, { status: 400 });
    const bytes = await joinUploadParts(userId, uploadId, parts, size);
    if (!bytes) return Response.json({ error: "Part of that file didn't arrive. Try again." }, { status: 400 });
    const mediaKey = uploadObjectKey(userId, ext);
    await putUpload(mediaKey, bytes, type);
    return Response.json({ mediaKey, imageKey: mediaKey }, { status: 201 });
  } catch (error) {
    console.error("Could not join the upload", error);
    return Response.json({ error: "Couldn't save that file. Try again." }, { status: 500 });
  } finally {
    await deleteUploadParts(userId, uploadId, parts);
  }
}
