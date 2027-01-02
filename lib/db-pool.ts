import { Pool, type PoolClient } from "pg";

/** Postgres's code for "no free connection", whether the role's or the server's. */
const NO_FREE_CONNECTION = "53300";

/** About four seconds in all. Connections come back quickly once a burst of requests is over. */
const WAITS_MS = [150, 300, 600, 1_000, 1_500];

type Connected = (error: Error | undefined, client: PoolClient | undefined, done: (release?: unknown) => void) => void;

const hasNoRoom = (error: unknown) => error instanceof Error && "code" in error && error.code === NO_FREE_CONNECTION;

/** Spread out, so requests that were turned away together don't all come back together. */
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms * (0.5 + Math.random())));

/**
 * A pool that waits and asks again when Postgres has no connection to give. Nothing has run at that
 * point, so asking again is safe for writes too. `pool.query` and transactions both start here.
 */
export class PatientPool extends Pool {
  private async open(): Promise<PoolClient> {
    for (const wait of WAITS_MS) {
      try {
        return await super.connect();
      } catch (error) {
        if (!hasNoRoom(error)) throw error;
        await pause(wait);
      }
    }
    return super.connect();
  }

  override connect(): Promise<PoolClient>;
  override connect(callback: Connected): void;
  override connect(callback?: Connected): Promise<PoolClient> | void {
    const opened = this.open();
    if (!callback) return opened;
    opened.then(
      (client) => callback(undefined, client, client.release as (release?: unknown) => void),
      (error: Error) => callback(error, undefined, () => {}),
    );
  }
}
