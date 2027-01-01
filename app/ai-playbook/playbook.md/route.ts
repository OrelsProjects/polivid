import { playbookMarkdown } from "@/lib/playbook";

/** The whole playbook as plain text, for agents that read pages. */
export function GET() {
  return new Response(playbookMarkdown(), { headers: { "content-type": "text/markdown; charset=utf-8" } });
}
