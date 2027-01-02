import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { TOPIC_FILMS } from "@/components/demos/films/topics";
import { SiteFooter } from "@/components/marketing/site-footer";
import { CALLS_NOTE, PLAYBOOK, PLAYBOOK_ENTRIES, PLAYBOOK_INTRO, PLAYBOOK_PATH, PLAYBOOK_TEXT_PATH, playbookEntry } from "@/lib/playbook";
import { ChapterNav, ChapterSelect } from "./chapter-nav";
import { DemoPicker } from "./demos";
import { PlaybookEntryView } from "./playbook-entry";
import { PlaybookSearch } from "./playbook-search";

export const metadata: Metadata = {
  title: "AI editing playbook",
  description: PLAYBOOK_INTRO,
  alternates: { canonical: PLAYBOOK_PATH, types: { "text/markdown": PLAYBOOK_TEXT_PATH } },
};

const CHAPTERS = PLAYBOOK.map(({ id, title }) => ({ id, title }));
const FEATURED = ["j-cut", "l-cut", "match-cut", "jump-cut", "smash-cut", "dissolve", "whip-pan", "speed-ramp"].map((id) => ({ id, title: playbookEntry(id)!.title }));

export default function AiPlaybookPage() {
  return (
    <div className="night min-h-full bg-background text-foreground">
      <header className="border-b border-border py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />
          <Link href="/settings/connect" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">Connect your AI</Link>
        </div>
      </header>
      <main id="main">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-[1.1]">The AI editing playbook</h1>
            <p className="mt-6 leading-7 text-muted-foreground">{PLAYBOOK_INTRO}</p>
            <p className="mt-4 leading-7 text-muted-foreground">
              {PLAYBOOK_ENTRIES.length} topics. An agent connected to PoliVid reads and searches them with{" "}
              <code className="text-foreground">read_editing_playbook</code>. Any other agent can read the{" "}
              <a href={PLAYBOOK_TEXT_PATH} className="text-foreground underline underline-offset-4">whole playbook as plain text</a>.
            </p>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">{CALLS_NOTE}</p>
          </div>
          <DemoPicker topics={FEATURED} />
        </div>
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <ChapterNav chapters={CHAPTERS} />
          <div className="min-w-0">
            <PlaybookSearch>
              <ChapterSelect chapters={CHAPTERS} />
            </PlaybookSearch>
            {PLAYBOOK.map((chapter) => (
              <section key={chapter.id} id={chapter.id} data-chapter aria-labelledby={`${chapter.id}-title`} className="scroll-mt-20 pt-12">
                <h2 id={`${chapter.id}-title`} className="text-2xl font-semibold tracking-tight">{chapter.title}</h2>
                <p className="mt-2 mb-4 max-w-2xl leading-7 text-muted-foreground">{chapter.intro}</p>
                {chapter.entries.map((entry) => <PlaybookEntryView key={entry.id} entry={entry} demo={entry.id in TOPIC_FILMS} />)}
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
