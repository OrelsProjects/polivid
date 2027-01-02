import { AsyncLocalStorage } from "node:async_hooks";
import type { Adapter } from "next-auth/adapters";
import { BusyError } from "@/lib/busy";

/** One per check of who is signed in. Holds what went wrong, if anything did. */
const lookup = new AsyncLocalStorage<{ error?: unknown }>();

/**
 * Auth.js answers "signed out" when the database can't be asked, and only logs the reason. This remembers
 * the reason, so `knownSession` can tell a failed check from a real sign-out.
 */
export const rememberFailures = (adapter: Adapter): Adapter => {
  const watched = <Args extends unknown[], Result>(ask: ((...args: Args) => Result) | undefined) =>
    ask &&
    (async (...args: Args) => {
      try {
        return await ask(...args);
      } catch (error) {
        const check = lookup.getStore();
        if (check) check.error = error;
        throw error;
      }
    });
  return {
    ...adapter,
    getSessionAndUser: watched(adapter.getSessionAndUser),
    updateSession: watched(adapter.updateSession),
    deleteSession: watched(adapter.deleteSession),
  } as Adapter;
};

/** The session, or null for someone who really is signed out. Throws BusyError when the check itself failed. */
export const knownSession = async <Session>(read: () => Promise<Session | null>): Promise<Session | null> => {
  const check: { error?: unknown } = {};
  const session = await lookup.run(check, read);
  if (!session && check.error) throw new BusyError(check.error);
  return session;
};
