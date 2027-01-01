import { auth } from "@/auth";
import { rangedBytesResponse } from "@/lib/http/range";
import { hasS3Config } from "@/lib/storage/s3";
import { uploadKeysForName } from "@/lib/storage/upload-key";
import { firstStoredUpload, removeUpload } from "@/lib/uploads/remove";

const resolveKeys = async (context: { params: Promise<{ name: string }> }) => {
  const { name } = await context.params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { userId: null, keys: [] as string[] };
  return { userId, keys: uploadKeysForName(userId, name) };
};

/** Streams one of the signed-in user's pictures. Keys are unique, so the bytes never change. */
export async function GET(request: Request, context: { params: Promise<{ name: string }> }) {
  const { userId, keys } = await resolveKeys(context);
  if (!userId) return new Response("Sign in to see this picture.", { status: 401 });
  if (keys.length === 0 || !hasS3Config()) return new Response("Not found.", { status: 404 });

  try {
    const found = await firstStoredUpload(keys);
    if (!found) return new Response("Not found.", { status: 404 });
    return rangedBytesResponse(
      found.upload.bytes,
      found.upload.contentType,
      request.headers.get("range"),
      "private, max-age=31536000, immutable",
    );
  } catch (error) {
    console.error("Could not read the upload", { keys, error });
    return new Response("Couldn't load this picture.", { status: 500 });
  }
}

/** Removes a picture from the library. Videos that are still being made keep theirs. */
export async function DELETE(_request: Request, context: { params: Promise<{ name: string }> }) {
  const { userId, keys } = await resolveKeys(context);
  if (!userId) return Response.json({ error: "Sign in to delete a picture." }, { status: 401 });

  try {
    const outcome = await removeUpload(userId, keys);
    if (outcome === "missing") return Response.json({ error: "That picture is not available." }, { status: 404 });
    if (outcome === "in_use") {
      return Response.json(
        { error: "A video that's still being made uses this picture. Delete it after the video finishes." },
        { status: 409 },
      );
    }
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Could not delete the upload", error);
    const denied = error instanceof Error && (error.name === "AccessDenied" || error.message.includes("Access Denied"));
    return Response.json(
      {
        error: denied
          ? "Storage isn't allowed to delete pictures yet."
          : "Couldn't delete that picture. Try again.",
      },
      { status: 500 },
    );
  }
}
