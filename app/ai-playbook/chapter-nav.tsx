"use client";

import { useEffect, useState } from "react";

interface Chapter {
  id: string;
  title: string;
}

/** Which chapter is being read: the last one whose top has passed the upper part of the window. */
const useCurrentChapter = (chapters: readonly Chapter[]) => {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const sections = chapters.map(({ id }) => document.getElementById(id)).filter((section) => section !== null);
    const read = () => setCurrent(sections.findLast((section) => !section.hidden && section.getBoundingClientRect().top < innerHeight * 0.3)?.id ?? null);
    const observer = new IntersectionObserver(read, { rootMargin: "-30% 0px -69% 0px" });
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, [chapters]);
  return current;
};

export function ChapterNav({ chapters }: { chapters: readonly Chapter[] }) {
  const current = useCurrentChapter(chapters);
  return (
    <nav aria-label="Chapters" className="hidden max-h-[calc(100dvh-4rem)] self-start overflow-y-auto lg:sticky lg:top-8 lg:block">
      <ol className="text-sm">
        {chapters.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current === id ? "location" : undefined}
              className="block rounded-md px-3 py-2 text-muted-foreground transition-colors hover:text-foreground aria-[current]:bg-secondary aria-[current]:font-medium aria-[current]:text-foreground"
            >
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The chapter list where there is no room for a side column. */
export function ChapterSelect({ chapters }: { chapters: readonly Chapter[] }) {
  const current = useCurrentChapter(chapters);
  return (
    <select
      aria-label="Go to a chapter"
      value={current ?? ""}
      onChange={(event) => {
        location.hash = event.target.value;
      }}
      className="h-12 w-32 shrink-0 rounded-xl border border-border bg-card px-3 text-base sm:w-48 lg:hidden"
    >
      <option value="" disabled>Chapters</option>
      {chapters.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
    </select>
  );
}
