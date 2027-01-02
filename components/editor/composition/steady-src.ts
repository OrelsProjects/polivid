import { createContext, useContext, useState } from "react";

/** Whether the editor's preview is playing. False everywhere else, such as in an export. */
export const PreviewPlaying = createContext(false);

/**
 * A clip's address, held still while the preview plays. The address changes when the clip has been
 * preloaded, and a clip that changes address mid-play goes black for a moment.
 */
export const useSteadySrc = (assetId: string | undefined, src: string | null) => {
  const playing = useContext(PreviewPlaying);
  const [held, setHeld] = useState({ assetId, src });
  const keep = playing && held.assetId === assetId && held.src !== null;
  if (keep || (held.assetId === assetId && held.src === src)) return held.src;
  setHeld({ assetId, src });
  return src;
};
