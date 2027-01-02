import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { PatientPool } from "./db-pool";

/** A stand-in for pg's client. The first `refusals` of them are turned away the way Postgres does it. */
const poolThatRefuses = (refusals: number, code = "53300") => {
  const tries = { count: 0 };
  class FakeClient extends EventEmitter {
    /** pg-pool keeps a returned connection only while this is true. */
    _queryable = true;
    connect(done: (error?: Error) => void) {
      tries.count += 1;
      const refused = tries.count <= refusals;
      setImmediate(() => done(refused ? Object.assign(new Error("too many connections for role"), { code }) : undefined));
    }
    query(_text: string, _values: unknown, done: (error: Error | null, result: unknown) => void) {
      setImmediate(() => done(null, { rows: [{ ok: 1 }] }));
    }
    end(done?: () => void) {
      done?.();
    }
    ref() {}
    unref() {}
  }
  return { pool: new PatientPool({ Client: FakeClient as never, max: 2 }), tries };
};

test("a query waits for a free connection instead of failing", async () => {
  const { pool, tries } = poolThatRefuses(2);
  const result = await pool.query("SELECT 1");
  assert.deepEqual(result.rows, [{ ok: 1 }]);
  assert.equal(tries.count, 3);
  await pool.end();
});

test("so does a transaction, and its connection goes back to the pool", async () => {
  const { pool, tries } = poolThatRefuses(1);
  const client = await pool.connect();
  client.release();
  assert.equal(pool.idleCount, 1);
  assert.equal(tries.count, 2);
  await pool.end();
});

test("any other failure is reported at once", async () => {
  const { pool, tries } = poolThatRefuses(1, "28P01");
  await assert.rejects(pool.query("SELECT 1"), /too many connections for role/);
  assert.equal(tries.count, 1);
  await pool.end();
});

test("it gives up when no connection comes free", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { pool, tries } = poolThatRefuses(Infinity);
  let settled = false;
  const query = pool.query("SELECT 1").finally(() => (settled = true));
  query.catch(() => {});
  for (let turn = 0; turn < 200 && !settled; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(3_000);
  }
  await assert.rejects(query, { code: "53300" });
  assert.equal(tries.count, 6);
});
