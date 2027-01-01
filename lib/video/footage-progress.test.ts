import "../../scripts/server-only-stub.cjs";
import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { ClipReport } from "./clip-progress";

// Loading the filming code loads the database client, which wants an address. Nothing here connects to it.
process.env.DATABASE_URL = "postgresql://nobody@127.0.0.1:1/none";

/** Answers each poll with the next reply, then the finished file. Waits between polls take no time. */
const playBack = (replies: object[]) => {
  process.env.OPENROUTER_API_KEY = "test";
  const waits: number[] = [];
  const real = setTimeout;
  mock.method(globalThis, "setTimeout", (run: () => void, ms: number) => {
    waits.push(ms);
    return real(run, 0);
  });
  mock.method(globalThis, "fetch", async (url: string) =>
    url.endsWith("/content") ? new Response(new Uint8Array(2000), { headers: { "content-type": "video/mp4" } }) : Response.json(replies.shift()),
  );
  return waits;
};

afterEach(() => mock.restoreAll());

test("each change OpenRouter reports is passed on once, and polls are 10 seconds apart", async () => {
  const { finishFootage } = await import("./footage");
  const waits = playBack([
    { status: "pending", status_detail: "queued_at_provider" },
    { status: "in_progress", status_detail: "generating", progress: 30 },
    { status: "in_progress", status_detail: "generating", progress: 30 },
    { status: "in_progress", status_detail: "finalizing" },
    { status: "completed" },
  ]);
  const reports: ClipReport[] = [];
  const bytes = await finishFootage("job", "openrouter", async () => true, async (id, report) => {
    assert.equal(id, "job");
    reports.push(report);
  });
  assert.equal(bytes.byteLength, 2000);
  assert.deepEqual(reports, [{ stage: "queued_at_provider" }, { stage: "generating", progressPct: 30 }, { stage: "finalizing" }]);
  assert.equal(waits.reduce((sum, ms) => sum + ms, 0), 4 * 10_000);
});

test("failing to save progress never stops the clip", async () => {
  const { finishFootage } = await import("./footage");
  playBack([{ status: "in_progress", progress: 10 }, { status: "completed" }]);
  mock.method(console, "error", () => undefined);
  const bytes = await finishFootage("job", "openrouter", async () => true, async () => {
    throw new Error("database is away");
  });
  assert.equal(bytes.byteLength, 2000);
});

test("a cancel is noticed between polls", async () => {
  const { finishFootage, FootageStopped } = await import("./footage");
  playBack([{ status: "in_progress" }, { status: "in_progress" }]);
  let checks = 0;
  await assert.rejects(finishFootage("job", "openrouter", async () => (checks += 1) < 3), FootageStopped);
});
