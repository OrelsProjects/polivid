/** "now" is on screen under the playhead, "visible" is elsewhere on screen, "ahead" may be wanted later. */
export type Priority = "now" | "visible" | "ahead";

const ORDER: readonly Priority[] = ["now", "visible", "ahead"];

/**
 * Runs a few loads at a time, the most wanted first. "ahead" never takes more than `ahead` of the
 * `lanes`, so something on screen doesn't wait for something that isn't.
 */
export const createLoadQueue = ({ lanes, ahead }: { lanes: number; ahead: number }) => {
  const waiting: Record<Priority, (() => Promise<unknown>)[]> = { now: [], visible: [], ahead: [] };
  let running = 0;
  let runningAhead = 0;

  const start = () => {
    while (running < lanes) {
      const priority = ORDER.find((one) => waiting[one].length > 0 && (one !== "ahead" || runningAhead < ahead));
      if (!priority) return;
      const work = waiting[priority].shift()!;
      running += 1;
      if (priority === "ahead") runningAhead += 1;
      void work()
        .catch(() => undefined)
        .finally(() => {
          running -= 1;
          if (priority === "ahead") runningAhead -= 1;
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
