/** "now" is on screen under the playhead, "visible" is elsewhere on screen, "clip" is a whole video, "ahead" may be wanted later. */
export type Priority = "now" | "visible" | "clip" | "ahead";

const ORDER: readonly Priority[] = ["now", "visible", "clip", "ahead"];

/**
 * Runs a few loads at a time, the most wanted first. "clip" and "ahead" never take more than their own
 * share of the `lanes`, so something on screen doesn't wait for something that isn't.
 */
export const createLoadQueue = ({ lanes, clip, ahead }: { lanes: number; clip: number; ahead: number }) => {
  const most: Record<Priority, number> = { now: lanes, visible: lanes, clip, ahead };
  const waiting: Record<Priority, (() => Promise<unknown>)[]> = { now: [], visible: [], clip: [], ahead: [] };
  const active: Record<Priority, number> = { now: 0, visible: 0, clip: 0, ahead: 0 };
  let running = 0;

  const start = () => {
    while (running < lanes) {
      const priority = ORDER.find((one) => waiting[one].length > 0 && active[one] < most[one]);
      if (!priority) return;
      const work = waiting[priority].shift()!;
      running += 1;
      active[priority] += 1;
      void work()
        .catch(() => undefined)
        .finally(() => {
          running -= 1;
          active[priority] -= 1;
          start();
        });
    }
  };

  return {
    /** Returns a way to call it off. That does nothing once the load has begun. */
    add: (priority: Priority, work: () => Promise<unknown>) => {
      waiting[priority].push(work);
      start();
      return () => {
        const place = waiting[priority].indexOf(work);
        if (place >= 0) waiting[priority].splice(place, 1);
      };
    },
  };
};
