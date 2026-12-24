import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import type { SeedanceFix } from "@/lib/video/seedance-guard";

type ErrorBody = {
  error?: string;
  code?: string;
  required?: number;
  balance?: number;
  fix?: SeedanceFix;
};

export const isFetchBaseQueryError = (error: unknown): error is FetchBaseQueryError =>
  typeof error === "object" && error !== null && "status" in error;

const errorBody = (error: unknown): ErrorBody | null => {
  if (!isFetchBaseQueryError(error)) return null;
  return typeof error.data === "object" && error.data !== null ? (error.data as ErrorBody) : null;
};

/** HTTP status of a failed request, or null for network and parsing failures. */
export const apiErrorStatus = (error: unknown) =>
  isFetchBaseQueryError(error) && typeof error.status === "number" ? error.status : null;

/**
 * The route's `{ error }` message, or the fallback when it sent none. Vercel answers for us when a
 * request is too big or runs too long, and its `error` is an object. Rendering that crashes the page,
 * so only text counts as a message.
 */
export const apiErrorMessage = (error: unknown, fallback: string) => {
  const message: unknown = errorBody(error)?.error;
  if (typeof message === "string" && message) return message;
  return apiErrorStatus(error) === 413 ? "That's too large to upload. Choose a smaller file." : fallback;
};

/** The one call that fixes a refused request, such as making a picture again with Seedream. */
export const apiErrorFix = (error: unknown) => errorBody(error)?.fix ?? null;

/** Credit shortfall from a 402 `insufficient_credits` response, or null for any other error. */
export const insufficientCredits = (error: unknown) => {
  const body = errorBody(error);
  if (apiErrorStatus(error) !== 402 || body?.code !== "insufficient_credits") return null;
  return { required: body.required ?? 0, balance: body.balance ?? 0 };
};

export const loginPath = (callbackUrl: string) => `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;
