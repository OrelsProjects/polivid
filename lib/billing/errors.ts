export class InsufficientCreditsError extends Error {
  constructor(
    readonly required: number,
    readonly balance: number,
  ) {
    super(
      required > 0
        ? `This needs ${required} credits. You have ${balance}.`
        : "You need credits to continue.",
    );
    this.name = "InsufficientCreditsError";
  }
}

/**
 * The account may not make anything. A kind of InsufficientCreditsError, so every place that already
 * stops on missing credits stops on this too, with this message.
 */
export class CreationBlockedError extends InsufficientCreditsError {
  constructor() {
    super(0, 0);
    this.message = "Creating videos is turned off for this account.";
    this.name = "CreationBlockedError";
  }
}

export const insufficientCreditsResponse = (error: InsufficientCreditsError) =>
  Response.json(
    {
      code: "insufficient_credits",
      error: error.message,
      required: error.required,
      balance: error.balance,
    },
    { status: 402 },
  );
