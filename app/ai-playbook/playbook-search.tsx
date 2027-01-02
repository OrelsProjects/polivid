"use client";

import { Search } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Words with a space before each, so that a search matches from the start of a word: "J-cut" is " j cut ". */
const fold = (text: string) => ` ${(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `;

/** Its words, with a space between one element's and the next's. What a demo draws is left out. */
const textOf = (element: Element | null): string => {
  if (!element) return "";
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, (node) => (node.parentElement?.closest("[data-demo]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ");
};

interface Indexed {
  element: HTMLElement;
  title: string;
  names: string;
  all: string;
}

const readEntries = (): Indexed[] =>
  [...document.querySelectorAll<HTMLElement>("[data-entry]")].map((element) => ({
    element,
    title: element.querySelector("[data-title]")?.textContent ?? "",
    names: fold(textOf(element.querySelector("[data-names]"))),
    all: fold(textOf(element)),
  }));

/** Filters the topics that are already on the page, so their text isn't sent twice. `children` sit beside the field. */
export function PlaybookSearch({ children }: { children?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ count: number; named: { id: string; title: string }[] } | null>(null);
  const entries = useRef<Indexed[] | null>(null);

  const filter = (value: string) => {
    setQuery(value);
    entries.current ??= readEntries();
    const phrase = fold(value).trimEnd();
    const words = phrase
      .split(" ")
      .filter(Boolean)
      .map((word) => ` ${word}`);
    // The whole phrase where there is one, and otherwise every word of it anywhere.
    const exact = entries.current.filter((entry) => entry.all.includes(phrase));
    const shown = new Set(words.length === 0 || exact.length > 0 ? exact : entries.current.filter((entry) => words.every((word) => entry.all.includes(word))));
    for (const entry of entries.current) entry.element.hidden = words.length > 0 && !shown.has(entry);
    for (const chapter of document.querySelectorAll<HTMLElement>("[data-chapter]")) {
      chapter.hidden = !chapter.querySelector("[data-entry]:not([hidden])");
    }
    setFound(
      words.length === 0
        ? null
        : {
            count: shown.size,
            named: [...shown]
              .filter((entry) => words.every((word) => entry.names.includes(word)))
              .slice(0, 8)
              .map(({ element, title }) => ({ id: element.id, title })),
          },
    );
  };

  useEffect(() => {
    const openTarget = () => {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (!target) return;
      // A link can lead to a topic that the search has hidden.
      if (target.closest("[hidden]")) filter("");
      if (target instanceof HTMLDetailsElement) target.open = true;
      // After the page has settled: clearing the search changes what is above the topic.
      requestAnimationFrame(() => target.scrollIntoView());
    };
    openTarget();
    addEventListener("hashchange", openTarget);
    return () => removeEventListener("hashchange", openTarget);
  }, []);

  return (
    <>
      <div className="sticky top-0 z-10 -mx-4 bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex gap-2">
          <label className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-xl border border-border bg-card px-4 focus-within:ring-2 focus-within:ring-ring">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <span className="sr-only">Search the playbook</span>
            <input
              type="search"
              value={query}
              onChange={(event) => filter(event.target.value)}
              placeholder="Search topics"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </label>
          {children}
        </div>
        <p role="status" className="px-1 pt-2 text-sm text-muted-foreground empty:hidden">
          {!found ? "" : found.count === 0 ? "Nothing matches. Try fewer words." : `${found.count} ${found.count === 1 ? "topic" : "topics"}`}
        </p>
      </div>
      {found && found.named.length > 0 && found.count > 1 ? (
        <ul aria-label="Matching names" className="flex flex-wrap gap-x-5 px-1">
          {found.named.map(({ id, title }) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
                {title}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
