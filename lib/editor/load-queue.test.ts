import assert from "node:assert/strict";
import test from "node:test";
import { createLoadQueue, type Priority } from "./load-queue";

const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A queue whose loads finish only when told to. */
const setup = () => {
  const queue = createLoadQueue({ lanes: 4, clip: 1, ahead: 2 });
  const started: string[] = [];
  const finish = new Map<string, (failed?: boolean) => void>();
  const add = (name: string, priority: Priority) =>
    queue.add(priority, () => {
      started.push(name);
      return new Promise<void>((resolve, reject) => finish.set(name, (failed) => (failed ? reject(new Error(name)) : resolve())));
    });
  return { add, started, finish: async (name: string, failed = false) => (finish.get(name)!(failed), settle()) };
};

test("never more than the lanes, and only some of them for loading ahead", async () => {
  const { add, started } = setup();
  for (let index = 0; index < 10; index += 1) add(`ahead${index}`, "ahead");
  assert.deepEqual(started, ["ahead0", "ahead1"]);
  for (let index = 0; index < 10; index += 1) add(`tile${index}`, "visible");
  assert.deepEqual(started, ["ahead0", "ahead1", "tile0", "tile1"]);
});

test("what is under the playhead goes first", async () => {
  const { add, started, finish } = setup();
  for (let index = 0; index < 6; index += 1) add(`tile${index}`, "visible");
  add("playhead", "now");
  await finish("tile0");
  assert.equal(started.at(-1), "playhead");
});

test("a load that fails frees its place", async () => {
  const { add, started, finish } = setup();
  for (let index = 0; index < 3; index += 1) add(`ahead${index}`, "ahead");
  await finish("ahead0", true);
  assert.deepEqual(started, ["ahead0", "ahead1", "ahead2"]);
});

test("a load that is no longer wanted never starts", async () => {
  const { add, started, finish } = setup();
  for (let index = 0; index < 4; index += 1) add(`tile${index}`, "visible");
  const cancel = add("gone", "visible");
  add("kept", "visible");
  cancel();
  await finish("tile0");
  assert.equal(started.at(-1), "kept");
});

test("one whole video at a time, before the loading ahead", async () => {
  const { add, started, finish } = setup();
  for (let index = 0; index < 2; index += 1) add(`tile${index}`, "visible");
  for (let index = 0; index < 3; index += 1) add(`ahead${index}`, "ahead");
  for (let index = 0; index < 2; index += 1) add(`clip${index}`, "clip");
  await finish("tile0");
  await finish("tile1");
  assert.deepEqual(started.slice(2), ["ahead0", "ahead1", "clip0"]);
  await finish("clip0");
  assert.equal(started.at(-1), "clip1");
});
