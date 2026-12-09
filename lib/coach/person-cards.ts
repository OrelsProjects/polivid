import type { UIMessage } from "ai";
import { BROWSER_TOOL_NAMES, PERSON_TOOL_NAMES } from "@/lib/tools/registry";

type Part = UIMessage["parts"][number];

/** At most this many browser results ride along with a message. */
const MAX_BROWSER_OUTPUTS = 100;

const toolNameOf = (part: Part) => (part.type.startsWith("tool-") ? part.type.slice("tool-".length) : "");

const callIdOf = (part: Part) =>
  "toolCallId" in part && typeof part.toolCallId === "string" ? part.toolCallId : "";

const stateOf = (part: Part) => ("state" in part && typeof part.state === "string" ? part.state : "");

const isWaitingCard = (part: Part) =>
  (PERSON_TOOL_NAMES as readonly string[]).includes(toolNameOf(part)) &&
  stateOf(part) === "input-available" &&
  Boolean(callIdOf(part));

/** Cards in this message still waiting for the person: a question, a look to confirm. */
export const waitingCards = (message: UIMessage | undefined) =>
  message?.role === "assistant"
    ? message.parts.filter(isWaitingCard).map((part) => ({ toolName: toolNameOf(part), toolCallId: callIdOf(part) }))
    : [];

/** A question takes the typed words as its answer. Any other card gets them as the person's reply. */
export const typedReplyOutput = (toolName: string, text: string): unknown =>
  toolName === "app_ask_question" ? text : { reply: text };

/** The reply the person typed to a card, when they typed one instead of using it. */
export const typedReplyOf = (output: unknown) =>
  output && typeof output === "object" && "reply" in output && typeof (output as { reply?: unknown }).reply === "string"
    ? (output as { reply: string }).reply
    : "";

/** Typing while a card waits answers that card with the typed words. */
export const answerWaitingCards = (message: UIMessage, text: string): UIMessage => ({
  ...message,
  parts: message.parts.map((part) =>
    isWaitingCard(part)
      ? ({ ...part, state: "output-available", output: typedReplyOutput(toolNameOf(part), text) } as Part)
      : part,
  ),
});

export type BrowserToolOutput = { toolCallId: string; output: unknown };

/** Results the browser holds for the tools it answers, newest last. */
export const browserToolOutputs = (messages: readonly UIMessage[]): BrowserToolOutput[] =>
  messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => message.parts)
    .filter(
      (part) =>
        (BROWSER_TOOL_NAMES as readonly string[]).includes(toolNameOf(part)) &&
        stateOf(part) === "output-available" &&
        Boolean(callIdOf(part)),
    )
    .map((part) => ({ toolCallId: callIdOf(part), output: "output" in part ? part.output : undefined }))
    .slice(-MAX_BROWSER_OUTPUTS);

/** Read the browser's results from a request body. Anything malformed is dropped. */
export const parseBrowserToolOutputs = (value: unknown): BrowserToolOutput[] => {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-MAX_BROWSER_OUTPUTS)
    .filter(
      (item): item is BrowserToolOutput =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as { toolCallId?: unknown }).toolCallId === "string" &&
        (item as { toolCallId: string }).toolCallId.length > 0 &&
        (item as { toolCallId: string }).toolCallId.length <= 200 &&
        (item as { output?: unknown }).output !== undefined,
    );
};

/**
 * Give the saved chat the browser's results for browser tools it is still missing.
 * A saved result is never replaced, and server tools are never touched: only a call the
 * saved chat still shows as waiting takes the browser's answer.
 */
export const fillBrowserToolOutputs = (messages: readonly UIMessage[], outputs: readonly BrowserToolOutput[]) => {
  if (outputs.length === 0) return [...messages];
  const byCallId = new Map(outputs.map((item) => [item.toolCallId, item.output]));
  return messages.map((message) => {
    if (message.role !== "assistant") return message;
    let changed = false;
    const parts = message.parts.map((part) => {
      if (!(BROWSER_TOOL_NAMES as readonly string[]).includes(toolNameOf(part))) return part;
      if (stateOf(part) !== "input-available") return part;
      const callId = callIdOf(part);
      if (!byCallId.has(callId)) return part;
      changed = true;
      return { ...part, state: "output-available", output: byCallId.get(callId) } as Part;
    });
    return changed ? { ...message, parts } : message;
  });
};
