/** Next.js hides a server error's message from the page but passes its digest on, so the page can tell this one apart. */
const BUSY_DIGEST = "PV_BUSY";

/** The database couldn't be asked who is signed in. That is not the same as nobody being signed in. */
export class BusyError extends Error {
  readonly digest = BUSY_DIGEST;

  constructor(cause: unknown) {
    super("PoliVid is busy. Try again in a moment.", { cause });
    this.name = "BusyError";
  }
}

export const isBusy = (error: unknown) => error instanceof Error && "digest" in error && error.digest === BUSY_DIGEST;
