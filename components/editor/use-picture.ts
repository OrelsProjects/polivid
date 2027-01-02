"use client";

import { useLayoutEffect, useState } from "react";
import type { Priority } from "@/lib/editor/load-queue";
import { loadPicture } from "@/lib/editor/preview-loads";

/** The picture to draw: `src` once it has loaded, and the one before it until then. Null before the first. */
export const usePicture = (src: string | null, priority: Priority) => {
  const [shown, setShown] = useState<string | null>(null);
  useLayoutEffect(() => (src ? loadPicture(src, priority, () => setShown(src)) : undefined), [src, priority]);
  return shown;
};
