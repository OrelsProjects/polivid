import { createLoadQueue, type Priority } from "./load-queue";

/**
 * Every preview the editor loads, for the whole edit and not for each clip: each one is a request that
 * needs the database, and a long edit has hundreds.
 */
const queue = createLoadQueue({ lanes: 4, clip: 1, ahead: 2 });

/** Waits before asking again after a failure. It keeps its place, so a busy site gets fewer requests. */
const WAITS_MS = [700, 2_000];
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const loaded = new Set<string>();

const loadOnce = (src: string) =>
  new Promise<boolean>((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    image.src = src;
  });

/** Loads a picture into the browser's cache and then calls `onLoad`. Returns a way to call it off. */
export const loadPicture = (src: string, priority: Priority, onLoad?: () => void) => {
  if (loaded.has(src)) {
    onLoad?.();
    return () => {};
  }
  let wanted = true;
  const drop = queue.add(priority, async () => {
    for (const wait of [0, ...WAITS_MS]) {
      if (wait) await pause(wait);
      if (!wanted) return;
      if (loaded.has(src) || (await loadOnce(src))) {
        loaded.add(src);
        if (wanted) onLoad?.();
        return;
      }
    }
  });
  return () => {
    wanted = false;
    drop();
  };
};

/** Fetches JSON about a clip. Null when the site has none or can't be reached. */
export const loadPreviewJson = <Result>(url: string, priority: Priority) =>
  new Promise<Result | null>((resolve) => {
    queue.add(priority, async () => {
      try {
        for (const wait of [0, ...WAITS_MS]) {
          if (wait) await pause(wait);
          const response = await fetch(url).catch(() => null);
          if (response?.ok) return resolve((await response.json()) as Result);
          // Only a server in trouble is worth asking again.
          if (response && response.status < 500) break;
        }
      } catch {
        // Not JSON: the same as having none.
      }
      resolve(null);
    });
  });

/**
 * Downloads a whole video. Null when it can't be had, when `fits` says it is too big, or when it is called
 * off. Only one downloads at a time.
 */
export const loadClip = (url: string, signal: AbortSignal, fits: (bytes: number) => boolean) =>
  new Promise<Blob | null>((resolve) => {
    const drop = queue.add("clip", async () => {
      for (const wait of [0, ...WAITS_MS]) {
        if (wait) await pause(wait);
        if (signal.aborted) break;
        try {
          const response = await fetch(url, { signal });
          if (response.ok) {
            if (fits(Number(response.headers.get("Content-Length")))) return resolve(await response.blob());
            await response.body?.cancel();
            break;
          }
          if (response.status < 500) break;
        } catch {
          // The connection dropped. Ask again.
        }
      }
      resolve(null);
    });
    signal.addEventListener("abort", () => (drop(), resolve(null)), { once: true });
  });
