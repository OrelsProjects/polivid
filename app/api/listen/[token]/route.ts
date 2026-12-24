import { listenResponse } from "@/lib/listen/audio";
import { readListenToken } from "@/lib/listen/link";

/** The sound behind a listen link. No sign-in: the signed token is the permission. */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const item = readListenToken((await params).token);
  if (!item) return new Response("This link has expired.", { status: 404 });
  try {
    return (await listenResponse(item, request.headers.get("range"))) ?? new Response("Not found.", { status: 404 });
  } catch (error) {
    console.error("Could not play a listen link", { kind: item.kind, id: item.id, error });
    return new Response("Couldn't play this. Try again.", { status: 500 });
  }
}
