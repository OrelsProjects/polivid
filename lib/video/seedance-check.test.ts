import "../../scripts/server-only-stub.cjs";
import assert from "node:assert/strict";
import test, { before } from "node:test";
import type { SeedanceReason } from "@/lib/images/provenance";
import type { SeedanceCheckSteps } from "./seedance-check";
import { SeedanceFaceError } from "./seedance-guard";

let assertSeedanceBytes: typeof import("./seedance-check").assertSeedanceBytes;
let seedanceProblem: typeof import("./seedance-check").seedanceProblem;

before(async () => {
  // Loading the check loads the database client, which wants an address. Nothing here connects to it.
  process.env.DATABASE_URL = "postgresql://nobody@127.0.0.1:1/none";
  ({ assertSeedanceBytes, seedanceProblem } = await import("./seedance-check"));
});

const REASONS: SeedanceReason[] = ["not_seedream", "expired", "modified", "references"];

interface Picture {
  /** Why it isn't a Seedream still Seedance takes as a face, or "ok" when it is. */
  made: SeedanceReason | "ok";
  lifelike: boolean;
}

/** Stands in for the database, storage and the vision model, and counts the pictures looked at. */
const stepsFor = (pictures: Record<string, Picture>) => {
  const looked: string[] = [];
  const steps: SeedanceCheckSteps = {
    checkPicture: async (_userId, key) => {
      const { made } = pictures[key]!;
      return made === "ok" ? { ok: true, prompt: null } : { ok: false, reason: made, prompt: "A woman in a red coat" };
    },
    readPicture: async (key) => ({ bytes: new TextEncoder().encode(key), contentType: "image/png" }),
    showsLifelikeFace: async (bytes) => {
      const key = new TextDecoder().decode(bytes);
      looked.push(key);
      return pictures[key]!.lifelike;
    },
  };
  return { steps, looked };
};

const fileOf = (key: string) => ({ bytes: new TextEncoder().encode(key), contentType: "image/png" });

test("a drawing goes through wherever it came from", async () => {
  for (const made of REASONS) {
    const { steps } = stepsFor({ drawing: { made, lifelike: false } });
    assert.equal(await seedanceProblem("u", [{ key: "drawing" }], "9:16", steps), null, made);
    await assertSeedanceBytes("u", "drawing", fileOf("drawing"), "9:16", steps);
  }
});

test("a lifelike face that isn't a fresh Seedream still is refused when the video is requested", async () => {
  for (const made of REASONS) {
    const { steps } = stepsFor({ face: { made, lifelike: true } });
    const problem = await seedanceProblem("u", [{ key: "face" }], "9:16", steps);
    assert.ok(problem instanceof SeedanceFaceError, made);
    assert.equal(problem.reason, made);
  }
});

test("a lifelike face is refused again just before filming, except one already looked at", async () => {
  for (const made of ["not_seedream", "expired", "modified"] as const) {
    const { steps } = stepsFor({ face: { made, lifelike: true } });
    await assert.rejects(assertSeedanceBytes("u", "face", fileOf("face"), "9:16", steps), SeedanceFaceError, made);
  }
  const { steps, looked } = stepsFor({ face: { made: "references", lifelike: true } });
  await assertSeedanceBytes("u", "face", fileOf("face"), "9:16", steps);
  assert.deepEqual(looked, []);
});

test("a fresh Seedream still is never sent to the vision model", async () => {
  const { steps, looked } = stepsFor({ still: { made: "ok", lifelike: true } });
  assert.equal(await seedanceProblem("u", [{ key: "still" }], "9:16", steps), null);
  await assertSeedanceBytes("u", "still", fileOf("still"), "9:16", steps);
  assert.deepEqual(looked, []);
});

test("with several pictures, each is looked at once and the first lifelike face is the one named", async () => {
  const { steps, looked } = stepsFor({
    drawing: { made: "not_seedream", lifelike: false },
    first: { made: "not_seedream", lifelike: true },
    second: { made: "expired", lifelike: true },
  });
  const picked = [{ key: "drawing" }, { key: "first", characterId: "c" }, { key: "second" }, { key: "drawing" }];
  const problem = await seedanceProblem("u", picked, "9:16", steps);
  assert.equal(problem?.key, "first");
  // A character keeps its own face, so no redraw is offered.
  assert.equal(problem?.fix, null);
  assert.deepEqual(looked.toSorted(), ["drawing", "first", "second"]);
});
