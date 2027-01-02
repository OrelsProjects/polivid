import assert from "node:assert/strict";
import test from "node:test";
import { loadPicture, loadPreviewJson } from "./preview-loads";

/** The browser's Image. Each address fails as many times as `failures` says, then loads. */
const fakeImages = (failures: Record<string, number> = {}) => {
  const seen = { asked: [] as string[], open: 0, most: 0 };
  class FakeImage {
    onload?: () => void;
    onerror?: () => void;
    set src(src: string) {
      seen.asked.push(src);
      seen.open += 1;
      seen.most = Math.max(seen.most, seen.open);
      setImmediate(() => {
        seen.open -= 1;
        if ((failures[src] ?? 0) > 0) {
          failures[src] -= 1;
          this.onerror?.();
        } else this.onload?.();
      });
    }
  }
  (globalThis as { Image?: unknown }).Image = FakeImage;
  return seen;
};

test("a whole edit loads at most four pictures at a time", async () => {
  const seen = fakeImages();
  await Promise.all(
    Array.from({ length: 60 }, (_, index) => new Promise<void>((resolve) => loadPicture(`many/${index}`, "visible", resolve))),
  );
  assert.equal(seen.asked.length, 60);
  assert.equal(seen.most, 4);
});

test("a picture that is loaded already isn't asked for again", async () => {
  const seen = fakeImages();
  await new Promise<void>((resolve) => loadPicture("once", "now", resolve));
  let shown = false;
  loadPicture("once", "visible", () => (shown = true));
  assert.equal(shown, true);
  assert.deepEqual(seen.asked, ["once"]);
});

test("a picture that fails is asked for again", async () => {
  const seen = fakeImages({ flaky: 1 });
  await new Promise<void>((resolve) => loadPicture("flaky", "now", resolve));
  assert.deepEqual(seen.asked, ["flaky", "flaky"]);
});

test("JSON is asked for again when the server is in trouble, and not when there is none", async (t) => {
  let calls = 0;
  const answers = [new Response("busy", { status: 503 }), Response.json({ count: 3 }), new Response("none", { status: 404 })];
  t.mock.method(globalThis, "fetch", async () => answers[calls++]);
  assert.deepEqual(await loadPreviewJson("/a", "now"), { count: 3 });
  assert.equal(await loadPreviewJson("/b", "now"), null);
  assert.equal(calls, 3);
});
