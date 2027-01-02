import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createClipStore } from "./clip-store";

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** A browser with room for 150 MB (a phone). `sizes` gives each video's size in MB as its server reports it. */
const setup = (t: TestContext, sizes: Record<string, number> = {}, saveData = false) => {
  const asked: string[] = [];
  const revoked: string[] = [];
  let open = 0;
  let most = 0;
  Object.assign(globalThis, { window: { matchMedia: () => ({ matches: true }) } });
  Object.defineProperty(globalThis, "navigator", { value: { connection: { saveData } }, configurable: true });
  t.mock.method(URL, "createObjectURL", () => `blob:${asked.at(-1)}`);
  t.mock.method(URL, "revokeObjectURL", (url: string) => void revoked.push(url));
  t.mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(url);
    most = Math.max(most, ++open);
    await settle(1);
    open -= 1;
    const size = (sizes[url] ?? 1) * 1024 * 1024;
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "Content-Length": String(size) }),
      body: { cancel: async () => {} },
      blob: async () => ({ size }),
    };
  });
  return { store: createClipStore(), asked, revoked, most: () => most };
};

test("every video is downloaded once, in order, one at a time", async (t) => {
  const { store, asked, most } = setup(t);
  let told = 0;
  store.subscribe(() => (told += 1));
  store.want(["a", "b", "c"]);
  store.want(["a", "b", "c", "d"]);
  await settle(60);
  assert.deepEqual(asked, ["a", "b", "c", "d"]);
  assert.equal(most(), 1);
  assert.equal(told, 4);
  assert.deepEqual([...store.ready()], [["a", "blob:a"], ["b", "blob:b"], ["c", "blob:c"], ["d", "blob:d"]]);
});

test("a video that doesn't fit is left to stream, and a smaller one after it still loads", async (t) => {
  const { store } = setup(t, { first: 100, big: 90, small: 40 });
  store.want(["first", "big", "small"]);
  await settle(60);
  assert.deepEqual([...store.ready().keys()], ["first", "small"]);
});

test("closing the edit stops the rest and gives the memory back", async (t) => {
  const { store, asked, revoked } = setup(t);
  store.want(["a"]);
  await settle(20);
  store.want(["b", "c"]);
  store.close();
  await settle(40);
  assert.deepEqual(asked, ["a", "b"]);
  assert.deepEqual(revoked, ["blob:a"]);
  assert.equal(store.ready().size, 0);
});

test("nothing is preloaded for someone who saves data", async (t) => {
  const { store, asked } = setup(t, {}, true);
  store.want(["a"]);
  await settle(20);
  assert.deepEqual(asked, []);
});
