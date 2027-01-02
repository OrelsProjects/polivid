import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { playbookEntry, type PlaybookEntry } from "@/lib/playbook";
import { Demo, DemoThumb } from "./demos";

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-foreground">{label}</h4>
      <div className="mt-1">{children}</div>
    </div>
  );
}

const Items = ({ items, ordered = false }: { items: readonly string[]; ordered?: boolean }) => {
  const List = ordered ? "ol" : "ul";
  return (
    <List className={`${ordered ? "list-decimal" : "list-disc"} space-y-1 ps-5`}>
      {items.map((item) => <li key={item}>{item}</li>)}
    </List>
  );
};

/** One topic. Closed it is a name and a sentence, so a chapter can be read at a glance. With a demo, a picture of it too. */
export function PlaybookEntryView({ entry, demo }: { entry: PlaybookEntry; demo: boolean }) {
  return (
    <details id={entry.id} data-entry className="group scroll-mt-24 border-b border-border">
      <summary className="flex cursor-pointer list-none items-center gap-4 rounded-lg py-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span data-names className="flex flex-wrap items-baseline gap-x-2">
            <span data-title className="text-base font-semibold text-foreground">{entry.title}</span>
            {entry.also ? <span className="text-sm text-muted-foreground">{entry.also.join(", ")}</span> : null}
            {entry.level === "advanced" ? <span className="text-sm text-muted-foreground">· Advanced</span> : null}
          </span>
          <span className="mt-1 block leading-7 text-muted-foreground">{entry.what}</span>
        </span>
        {demo ? <span data-demo className="block aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-card group-open:hidden sm:w-36"><DemoThumb id={entry.id} /></span> : null}
        <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="max-w-2xl space-y-5 pb-10 leading-7 text-muted-foreground">
        {demo ? <div data-demo><Demo id={entry.id} /></div> : null}
        {entry.feel ? <Part label="Feels like">{entry.feel}</Part> : null}
        {entry.use ? <Part label="Use it for">{entry.use}</Part> : null}
        {entry.avoid ? <Part label="Avoid">{entry.avoid}</Part> : null}
        {entry.table ? (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${entry.title}, table`}>
            <table className={`w-full text-start text-sm leading-6 ${entry.table.head.length > 3 ? "min-w-md" : ""}`}>
              <thead>
                <tr className="border-b border-border">
                  {entry.table.head.map((cell, index) => <th key={index} scope="col" className="py-2 pe-4 text-start font-semibold text-foreground">{cell}</th>)}
                </tr>
              </thead>
              <tbody>
                {entry.table.rows.map((row, index) => (
                  <tr key={index} className="border-b border-border/60 align-top">
                    {row.map((cell, column) => <td key={column} className={`py-2 pe-4 ${column === 0 ? "text-foreground" : ""}`}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {entry.points ? <Items items={entry.points} /> : null}
        {entry.how ? <Part label="How"><Items items={entry.how} ordered /></Part> : null}
        {entry.calls ? (
          <Part label="Tool calls">
            <pre className="whitespace-pre-wrap rounded-lg border border-border bg-card p-4 text-sm leading-6 wrap-anywhere text-foreground">
              <code>{entry.calls.map((call) => `${call.tool} ${JSON.stringify(call.args, null, call.tool === "edit_batch" ? 2 : 0)}`).join("\n")}</code>
            </pre>
          </Part>
        ) : null}
        {entry.timing ? <Part label="Length and amount">{entry.timing}</Part> : null}
        {entry.mistakes ? <Part label="Common mistakes"><Items items={entry.mistakes} /></Part> : null}
        {entry.example ? <Part label="Seen in">{entry.example}</Part> : null}
        {entry.basis ? <Part label="Basis">{entry.basis}</Part> : null}
        {entry.related ? (
          <p className="text-sm">
            See also:{" "}
            {entry.related.map((id, index) => (
              <span key={id}>
                {index > 0 ? ", " : ""}
                <a href={`#${id}`} className="underline underline-offset-4 hover:text-foreground">{playbookEntry(id)?.title ?? id}</a>
              </span>
            ))}
          </p>
        ) : null}
      </div>
    </details>
  );
}
