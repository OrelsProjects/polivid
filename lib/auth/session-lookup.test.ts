import assert from "node:assert/strict";
import test from "node:test";
import type { Adapter } from "next-auth/adapters";
import { BusyError, isBusy } from "@/lib/busy";
import { knownSession, rememberFailures } from "./session-lookup";

/** Auth.js as it behaves today: a failed lookup is logged and answered with "no session". */
const authJs = (adapter: Adapter) => async () => {
  try {
    return ((await adapter.getSessionAndUser!("token")) as { user: string } | null) ?? null;
  } catch {
    return null;
  }
};
const adapterThat = (getSessionAndUser: () => Promise<unknown>) => rememberFailures({ getSessionAndUser } as unknown as Adapter);

test("a signed-in person has a session", async () => {
  const session = await knownSession(authJs(adapterThat(async () => ({ user: "ada" }))));
  assert.deepEqual(session, { user: "ada" });
});

test("no session in the database means signed out", async () => {
  assert.equal(await knownSession(authJs(adapterThat(async () => null))), null);
});

test("a database that can't answer is busy, not signed out", async () => {
  const cause = new Error("too many connections");
  const read = authJs(adapterThat(async () => Promise.reject(cause)));
  await assert.rejects(knownSession(read), (error) => error instanceof BusyError && isBusy(error) && error.cause === cause);
});

test("one person's failed check doesn't reach another's", async () => {
  let call = 0;
  const read = authJs(
    adapterThat(async () => {
      const mine = ++call;
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (mine === 1) throw new Error("too many connections");
      return null;
    }),
  );
  const [first, second] = await Promise.allSettled([knownSession(read), knownSession(read)]);
  assert.equal(first.status, "rejected");
  assert.deepEqual(second, { status: "fulfilled", value: null });
});

test("other errors aren't busy", () => {
  assert.equal(isBusy(new Error("no")), false);
  assert.equal(isBusy(Object.assign(new Error("no"), { digest: "123" })), false);
  assert.equal(isBusy(null), false);
});
