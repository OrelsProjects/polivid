/**
 * The renderer's own errors are written for its developer: a localhost address, a timeout,
 * a link to its docs. They mean nothing to the person waiting for a video, so they are logged
 * and the person is told something plain instead.
 */
export const RENDER_FAILED_MESSAGE = "Couldn't put the video together. Try again.";

const textOf = (error: unknown) => (error instanceof Error ? error.message : typeof error === "string" ? error : "");

/**
 * The renderer couldn't read a frame out of a clip. It usually can on a second pass (it comes
 * and goes with how much memory is free), so one more try is worth it.
 */
export const isFrameExtractionFailure = (error: unknown) =>
  /No frame found at position|Could not extract frame|\/proxy\?src=/.test(textOf(error));

/** An error in the renderer's words, not ours. */
export const isRendererError = (error: unknown) =>
  isFrameExtractionFailure(error) || /delayRender\(\)|remotion\.dev\/docs|Compositor error/.test(textOf(error));

/** Thrown when putting a video together failed and the cause is already in the log. */
export class RenderFailed extends Error {
  constructor() {
    super(RENDER_FAILED_MESSAGE);
    this.name = "RenderFailed";
  }
}
