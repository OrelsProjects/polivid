import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AudioPlayer } from "@/components/audio-player";
import { AuthCard } from "@/components/auth-card";
import { Skeleton } from "@/components/ui/skeleton";
import { LISTEN_LINK_HOURS, readListenToken, type ListenKind } from "@/lib/listen/link";

export const metadata: Metadata = { title: "Listen", robots: { index: false, follow: false }, referrer: "no-referrer" };

interface Props {
  params: Promise<{ token: string }>;
}

const TITLE: Record<ListenKind, string> = { song: "Song", voice: "Voice sample" };

async function Listen({ params }: Props) {
  // The link's age is checked against the clock, so this can't be prerendered.
  await connection();
  const { token } = await params;
  const item = readListenToken(token);
  if (!item) {
    return (
      <AuthCard title="This link has expired" subtitle={`Listen links work for ${LISTEN_LINK_HOURS} hours. Ask for a new one in the chat you got it from.`}>
        {null}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={TITLE[item.kind]} subtitle="Made with PoliVid">
      <AudioPlayer src={`/api/listen/${token}`} title={TITLE[item.kind]} variant="full" hideTitle />
    </AuthCard>
  );
}

/** Plays a song take or a designed voice from a link an agent shared. Opens without signing in. */
export default function ListenPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto mt-24 h-64 w-full max-w-sm rounded-3xl" />}>
      <Listen {...props} />
    </Suspense>
  );
}
