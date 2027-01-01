/**
 * Renders run one at a time in this process. Each one drives a headless browser and an
 * encoder, and two at once starve each other until neither can read its clips.
 */
let tail: Promise<unknown> = Promise.resolve();

/** How often a waiting job says it is still here. Well inside the time the page calls a job stalled. */
const WAITING_BEAT_MS = 30_000;

/** Runs `work` when every render asked for before it has ended. `onWaiting` is called now and then until then. */
export const withRenderSlot = async <T>(work: () => Promise<T>, onWaiting?: () => Promise<unknown>, beatMs = WAITING_BEAT_MS): Promise<T> => {
  const beat = onWaiting
    ? setInterval(() => void onWaiting().catch((error) => console.error("Could not update a job waiting to render", error)), beatMs)
    : undefined;
  const turn = () => {
    clearInterval(beat);
    return work();
  };
  const run = tail.then(turn, turn);
  tail = run.catch(() => undefined);
  return run;
};
