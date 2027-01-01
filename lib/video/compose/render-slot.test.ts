import assert from "node:assert/strict";
import test from "node:test";
import { withRenderSlot } from "./render-slot";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("renders run one at a time, in order, and a failed one doesn't block the next", async () => {
  const log: string[] = [];
  const render = (name: string, fails = false) => async () => {
    log.push(`${name} starts`);
    await wait(15);
    log.push(`${name} ends`);
    if (fails) throw new Error(name);
    return name;
  };
  const first = withRenderSlot(render("a", true));
  const second = withRenderSlot(render("b"));
  await assert.rejects(first, /a/);
  assert.equal(await second, "b");
  assert.deepEqual(log, ["a starts", "a ends", "b starts", "b ends"]);
});

test("a waiting render checks in until its turn, then stops", async () => {
  let beats = 0;
  let beatsAtStart = -1;
  const first = withRenderSlot(() => wait(60));
  const second = withRenderSlot(
    async () => {
      beatsAtStart = beats;
      await wait(40);
    },
    async () => {
      beats += 1;
    },
    10,
  );
  await Promise.all([first, second]);
  assert.ok(beatsAtStart > 0);
  assert.equal(beats, beatsAtStart);
});
