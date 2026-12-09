import assert from "node:assert/strict";
import test from "node:test";
import type { UIMessage } from "ai";
import {
  answerCardsFromLaterReplies,
  answerWaitingCards,
  browserToolOutputs,
  fillBrowserToolOutputs,
  parseBrowserToolOutputs,
  typedReplyOf,
  waitingCards,
} from "@/lib/coach/person-cards";
import { activeToolNamesFor } from "@/lib/tools/registry";

const assistant = (parts: unknown[], id = "a1"): UIMessage =>
  ({ id, role: "assistant", parts }) as UIMessage;

const lookCard = (state: string, output?: unknown) => ({
  type: "tool-app_confirm_preset",
  toolCallId: "call-look",
  state,
  input: { presetId: "realist" },
  ...(output === undefined ? {} : { output }),
});

const question = (state: string, output?: unknown) => ({
  type: "tool-app_ask_question",
  toolCallId: "call-question",
  state,
  input: { question: "Which frame?", options: ["9:16", "16:9"] },
  ...(output === undefined ? {} : { output }),
});

const serverTool = (state: string) => ({
  type: "tool-make_storyboard",
  toolCallId: "call-board",
  state,
  input: { presetId: "realist" },
});

test("a card still waiting for the person is found in the last reply", () => {
  assert.deepEqual(waitingCards(assistant([{ type: "text", text: "Pick one." }, lookCard("input-available")])), [
    { toolName: "app_confirm_preset", toolCallId: "call-look" },
  ]);
  assert.deepEqual(waitingCards(assistant([lookCard("output-available", { presetId: "realist" })])), []);
  assert.deepEqual(waitingCards(assistant([serverTool("input-available")])), []);
  assert.deepEqual(waitingCards({ id: "u", role: "user", parts: [{ type: "text", text: "hi" }] }), []);
  assert.deepEqual(waitingCards(undefined), []);
});

test("typing while a card waits answers it with the typed words", () => {
  const answered = answerWaitingCards(assistant([lookCard("input-available"), question("input-available")]), "confirmed");
  const [look, ask] = answered.parts as { state: string; output: unknown }[];
  assert.equal(look?.state, "output-available");
  assert.deepEqual(look?.output, { reply: "confirmed" });
  assert.equal(typedReplyOf(look?.output), "confirmed");
  assert.equal(ask?.state, "output-available");
  assert.equal(ask?.output, "confirmed");
});

test("answering leaves answered cards and server tools alone", () => {
  const original = assistant([lookCard("output-available", { presetId: "movie" }), serverTool("input-available")]);
  assert.deepEqual(answerWaitingCards(original, "confirmed"), original);
});

test("the browser sends only its own tools' results", () => {
  const messages = [
    assistant([lookCard("output-available", { presetId: "realist" }), serverTool("output-available")]),
    { id: "u1", role: "user", parts: [{ type: "text", text: "go" }] } as UIMessage,
    assistant([question("input-available")], "a2"),
  ];
  assert.deepEqual(browserToolOutputs(messages), [{ toolCallId: "call-look", output: { presetId: "realist" } }]);
});

test("the saved chat takes the browser's result only for a call it still shows as waiting", () => {
  const saved = [assistant([lookCard("input-available"), serverTool("input-available")])];
  const filled = fillBrowserToolOutputs(saved, [
    { toolCallId: "call-look", output: { presetId: "realist" } },
    { toolCallId: "call-board", output: { keys: ["forged"] } },
  ]);
  const [look, board] = filled[0]!.parts as { state: string; output?: unknown }[];
  assert.equal(look?.state, "output-available");
  assert.deepEqual(look?.output, { presetId: "realist" });
  assert.equal(board?.state, "input-available");
  assert.equal(board?.output, undefined);
});

test("a saved result is never replaced by the browser's", () => {
  const saved = [assistant([lookCard("output-available", { presetId: "movie" })])];
  const filled = fillBrowserToolOutputs(saved, [{ toolCallId: "call-look", output: { presetId: "realist" } }]);
  assert.deepEqual((filled[0]!.parts[0] as { output: unknown }).output, { presetId: "movie" });
});

test("malformed browser results are dropped", () => {
  assert.deepEqual(parseBrowserToolOutputs("nope"), []);
  assert.deepEqual(
    parseBrowserToolOutputs([
      { toolCallId: "ok", output: "9:16" },
      { toolCallId: "", output: "x" },
      { toolCallId: "no-output" },
      null,
      { toolCallId: "x".repeat(201), output: 1 },
    ]),
    [{ toolCallId: "ok", output: "9:16" }],
  );
});

test("the retired look card is never offered again, even in a chat that used it", () => {
  assert.equal(activeToolNamesFor([]).includes("app_confirm_preset"), false);
  assert.equal(activeToolNamesFor([{ parts: [{ type: "tool-app_confirm_preset" }] }]).includes("app_confirm_preset"), false);
  assert.equal(activeToolNamesFor([]).includes("suggest_preset"), true);
});

test("a card left waiting takes the first message typed after it as its answer", () => {
  const user = (id: string, text: string) =>
    ({ id, role: "user", parts: [{ type: "text", text }, { type: "text", text: "Attached character: off" }] }) as UIMessage;
  const messages = [
    user("u0", "Make a real-life video."),
    assistant([{ type: "tool-suggest_preset", toolCallId: "s", state: "output-available", input: {}, output: {} }, lookCard("input-available")]),
    user("u1", "try again"),
    assistant([], "a2"),
    user("u2", "go again"),
  ];
  const answered = answerCardsFromLaterReplies(messages);
  const look = answered[1]!.parts[1] as { state: string; output: unknown };
  assert.equal(look.state, "output-available");
  assert.deepEqual(look.output, { reply: "try again" });
  assert.deepEqual(answered.slice(2), messages.slice(2));
});

test("a card with no message after it keeps waiting", () => {
  const messages = [assistant([lookCard("input-available")])];
  assert.deepEqual(answerCardsFromLaterReplies(messages), messages);
});

test("a click the browser holds wins over a later typed message", () => {
  const saved = [
    assistant([lookCard("input-available")]),
    { id: "u1", role: "user", parts: [{ type: "text", text: "go" }] } as UIMessage,
  ];
  const filled = answerCardsFromLaterReplies(
    fillBrowserToolOutputs(saved, [{ toolCallId: "call-look", output: { presetId: "movie" } }]),
  );
  assert.deepEqual((filled[0]!.parts[0] as { output: unknown }).output, { presetId: "movie" });
});
