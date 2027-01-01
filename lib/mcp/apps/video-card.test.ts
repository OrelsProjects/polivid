import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { MCP_TOOL_DEFS } from "@/lib/tools/registry";
import { listMcpTools } from "../tool-list";
import { hasVideoCard, withVideoCard } from "./card-data";
import { isVideoCardUri, MCP_APP_MIME_TYPE, VIDEO_CARD_URI, videoCardHtml, videoCardResourceMeta } from "./video-card";

const ORIGIN = "https://www.example.com";

test("the card page is self-contained apart from the PoliVid origin", () => {
  const html = videoCardHtml(ORIGIN);
  assert.match(html, /^<!doctype html>/);
  assert.ok(html.includes(`data-origin="${ORIGIN}"`));
  assert.ok(html.includes("ui/initialize") && html.includes("ui/notifications/tool-result") && html.includes("tools/call"));
  assert.ok(html.includes("2026-01-26"));
  assert.ok(!html.includes("${"), "no unfilled template slots");
  const sources = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  for (const source of sources) assert.ok(source.startsWith(ORIGIN), source);
  assert.equal(MCP_APP_MIME_TYPE, "text/html;profile=mcp-app");
  assert.deepEqual(videoCardResourceMeta(ORIGIN).ui.csp.resourceDomains, [ORIGIN]);
});

test("make, get, and retry tools point at the card; others don't", () => {
  const tools = listMcpTools();
  for (const definition of MCP_TOOL_DEFS) {
    const listed = tools.find((tool) => tool.name === definition.name)!;
    const uri = (listed._meta as { ui?: { resourceUri?: string } } | undefined)?.ui?.resourceUri;
    assert.equal(uri === VIDEO_CARD_URI, hasVideoCard(definition), definition.name);
  }
  assert.ok(hasVideoCard({ name: "make_prompt_video", videoMode: "prompt" }));
  assert.ok(hasVideoCard({ name: "get_video" }));
  assert.ok(!hasVideoCard({ name: "edit_trim" }));
});

test("card data adds a page link, and a playback link only when ready", () => {
  const sign = (id: string) => `${ORIGIN}/api/editor/assets/token-for-${id}`;
  const queued = withVideoCard({ jobId: "j1", credits: 65 }, ORIGIN, sign) as { card: Record<string, string> };
  assert.equal(queued.card.pageUrl, `${ORIGIN}/videos/j1`);
  assert.equal(queued.card.playUrl, undefined);
  const ready = withVideoCard({ id: "j1", status: "succeeded", ready: true }, ORIGIN, sign) as { card: Record<string, string> };
  assert.equal(ready.card.playUrl, `${ORIGIN}/api/editor/assets/token-for-j1`);
  const quote = { needsConfirmation: true, credits: 65 };
  assert.equal(withVideoCard(quote, ORIGIN, sign), quote);
  const error = { error: "nope" };
  assert.equal(withVideoCard(error, ORIGIN, sign), error);
});

test("the card's address follows its contents, and earlier addresses still open it", () => {
  const print = createHash("sha256").update(videoCardHtml("")).digest("hex").slice(0, 12);
  assert.equal(VIDEO_CARD_URI, `ui://polivid/video-card-${print}.html`);
  for (const uri of [VIDEO_CARD_URI, "ui://polivid/video-card.html", "ui://polivid/video-card-0123456789ab.html"]) assert.ok(isVideoCardUri(uri), uri);
  for (const uri of ["ui://polivid/other.html", "ui://polivid/video-card-../x.html", "https://polivid/video-card.html"]) assert.ok(!isVideoCardUri(uri), uri);
});

test("a card whose approved video is in a project asks for it there", async () => {
  const calls = await approveInCard({ jobId: "j1", credits: 93, status: "queued", card: { videoId: "j1", pageUrl: `${ORIGIN}/p/proj/videos/j1`, project: "proj" } });
  assert.deepEqual(calls.map((call) => call.name), ["confirm_spend", "get_video"]);
  assert.deepEqual(calls[1].arguments, { videoId: "j1", project: "proj" });
});

interface CardCall {
  name: string;
  arguments: Record<string, unknown>;
}

/** Runs the card's own script against a stand-in host: shows a quote, clicks Approve, lets it check once. */
const approveInCard = async (approved: Record<string, unknown>): Promise<CardCall[]> => {
  const script = videoCardHtml(ORIGIN).match(/<script>([\s\S]*)<\/script>/)![1];
  const calls: CardCall[] = [];
  const ticks: (() => void)[] = [];
  const clicks: Record<string, () => void> = {};
  let receive: (event: unknown) => void = () => undefined;
  const element = (id: string) => ({
    style: {},
    classList: { toggle: () => undefined },
    getBoundingClientRect: () => ({ height: 1 }),
    setAttribute: () => undefined,
    getAttribute: () => null,
    addEventListener: (_type: string, listener: () => void) => (clicks[id] = listener),
  });
  const elements: Record<string, ReturnType<typeof element>> = {};
  const parent = {
    postMessage: (message: { id?: number; method?: string; params: CardCall }) => {
      if (message.id === undefined || !message.method) return;
      let result: unknown = {};
      if (message.method === "ui/initialize") result = { hostCapabilities: { serverTools: {} } };
      if (message.method === "tools/call") {
        calls.push(JSON.parse(JSON.stringify(message.params)) as CardCall);
        result = { structuredContent: message.params.name === "confirm_spend" ? approved : { id: "j1", status: "running" } };
      }
      setImmediate(() => receive({ source: parent, data: { jsonrpc: "2.0", id: message.id, result } }));
    },
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  runInNewContext(script, {
    window: { parent, addEventListener: (_type: string, listener: typeof receive) => (receive = listener) },
    document: { documentElement: { getAttribute: () => ORIGIN }, getElementById: (id: string) => (elements[id] ??= element(id)) },
    setTimeout: () => 0,
    setInterval: (tick: () => void) => ticks.push(tick),
    clearInterval: () => undefined,
  });
  await settle();
  const quote = { needsConfirmation: true, credits: 93, confirmToken: "t", quoteId: "q" };
  receive({ source: parent, data: { jsonrpc: "2.0", method: "ui/notifications/tool-result", params: { structuredContent: quote } } });
  clicks.approve();
  await settle();
  ticks[0]();
  await settle();
  return calls;
};
