import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { SiteFooter } from "@/components/marketing/site-footer";
import { CALLS_NOTE, PLAYBOOK, PLAYBOOK_ENTRIES, PLAYBOOK_INTRO, PLAYBOOK_PATH, PLAYBOOK_TEXT_PATH } from "@/lib/playbook";
import { PlaybookEntryView } from "./playbook-entry";
import { PlaybookSearch } from "./playbook-search";

export const metadata: Metadata = {
  title: "AI editing playbook",
  description: PLAYBOOK_INTRO,
  alternates: { canonical: PLAYBOOK_PATH, types: { "text/markdown": PLAYBOOK_TEXT_PATH } },
};

export default function AiPlaybookPage() {
  return (
    <>
      <header className="border-b border-border px-4 py-5 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Logo />
          <Link href="/settings/connect" className="text-sm font-medium underline underline-offset-4">Connect your AI</Link>
        </div>
      </header>
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Chapters" className="hidden self-start lg:sticky lg:top-8 lg:block">
          <ol className="space-y-1 text-sm">
            {PLAYBOOK.map((chapter) => (
              <li key={chapter.id}>
                <a href={`#${chapter.id}`} className="block py-1 text-muted-foreground hover:text-foreground">{chapter.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <main id="main" className="min-w-0 max-w-3xl">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">The AI editing playbook</h1>
          <p className="mt-6 leading-7 text-muted-foreground">{PLAYBOOK_INTRO}</p>
          <p className="mt-4 leading-7 text-muted-foreground">
            {PLAYBOOK_ENTRIES.length} topics. An agent connected to PoliVid reads and searches them with{" "}
            <code className="text-foreground">read_editing_playbook</code>. Any other agent can read the{" "}
            <a href={PLAYBOOK_TEXT_PATH} className="underline underline-offset-4 hover:text-foreground">whole playbook as plain text</a>.
          </p>
          <p className="mt-4 text-sm leading-6 text-muted-foreground">{CALLS_NOTE}</p>
          <div className="mt-8">
            <PlaybookSearch />
            {PLAYBOOK.map((chapter) => (
              <section key={chapter.id} id={chapter.id} data-chapter aria-labelledby={`${chapter.id}-title`} className="scroll-mt-20 pt-10">
                <h2 id={`${chapter.id}-title`} className="text-2xl font-semibold tracking-tight">{chapter.title}</h2>
                <p className="mt-2 mb-4 leading-7 text-muted-foreground">{chapter.intro}</p>
                {chapter.entries.map((entry) => <PlaybookEntryView key={entry.id} entry={entry} />)}
              </section>
            ))}
          </div>
        </main>
      </div>
      <SiteFooter />
    </>
  );
}
