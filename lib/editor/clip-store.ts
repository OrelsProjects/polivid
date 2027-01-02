import { loadClip } from "./preview-loads";

const MB = 1024 * 1024;

/** How much video to keep in the browser. Clips past it still play, streamed as they are reached. */
const clipBudget = () => (window.matchMedia("(pointer: coarse)").matches ? 150 * MB : 500 * MB);

/** The person asked their browser to use less data. */
const savesData = () => Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);

const NONE: ReadonlyMap<string, string> = new Map();

/** The videos of one open edit, downloaded whole before they are reached. `ready` gives each one's local address by its real one. */
export const createClipStore = () => {
  let ready = NONE;
  let room: number | null = null;
  let closing = new AbortController();
  const asked = new Set<string>();
  const listeners = new Set<() => void>();

  const load = async (url: string) => {
    const { signal } = closing;
    const clip = await loadClip(url, signal, (bytes) => bytes <= (room ?? 0));
    if (!clip || signal.aborted) return;
    room = (room ?? 0) - clip.size;
    ready = new Map(ready).set(url, URL.createObjectURL(clip));
    for (const tell of listeners) tell();
  };

  return {
    ready: () => ready,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Downloads these in order. Ones asked for before are left alone. */
    want: (urls: readonly string[]) => {
      if (savesData()) return;
      room ??= clipBudget();
      for (const url of urls) {
        if (asked.has(url)) continue;
        asked.add(url);
        void load(url);
      }
    },
    /** Stops what is still loading and gives the memory back. */
    close: () => {
      closing.abort();
      closing = new AbortController();
      for (const local of ready.values()) URL.revokeObjectURL(local);
      ready = NONE;
      room = null;
      asked.clear();
    },
  };
};
