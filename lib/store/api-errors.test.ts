import assert from "node:assert/strict";
import test from "node:test";
import { apiErrorMessage } from "./api-errors";

test("a route's message is shown, and anything else falls back", () => {
  assert.equal(apiErrorMessage({ status: 400, data: { error: "Pick a file." } }, "Failed."), "Pick a file.");
  assert.equal(apiErrorMessage({ status: 500, data: null }, "Failed."), "Failed.");
  assert.equal(apiErrorMessage({ status: "FETCH_ERROR", error: "offline" }, "Failed."), "Failed.");
});

test("Vercel's own error object never reaches the page", () => {
  const tooLarge = { status: 413, data: { error: { code: "413", message: "Request Entity Too Large" } } };
  assert.equal(apiErrorMessage(tooLarge, "Failed."), "That's too large to upload. Choose a smaller file.");
  const timedOut = { status: 504, data: { error: { code: "504", message: "An error occurred with your deployment" } } };
  assert.equal(apiErrorMessage(timedOut, "Failed."), "Failed.");
});
