import { auth } from "@/auth";
import { createSource, listSources } from "@/lib/studio/sources";

const userIdFrom = async () => {
  const session = await auth();
  return session?.user?.id ?? null;
};

export async function GET() {
  const userId = await userIdFrom();
  if (!userId) return Response.json({ error: "Sign in to see your sources." }, { status: 401 });
  const sources = await listSources(userId);
  return Response.json({ sources });
}

export async function POST(request: Request) {
  const userId = await userIdFrom();
  if (!userId) return Response.json({ error: "Sign in to save a source." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { title?: string; body?: string } | null;
  const text = body?.body?.trim() ?? "";
  if (!text) return Response.json({ error: "Paste some writing first." }, { status: 400 });
  const source = await createSource(userId, { title: body?.title ?? "", body: text });
  return Response.json({ source }, { status: 201 });
}
