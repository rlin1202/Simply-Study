"use client";

import { useSelectedLayoutSegment } from "next/navigation";

/** Exists while an item is open. ListDetail looks for it with CSS, so its panes stay static. */
export function OpenMarker() {
  return useSelectedLayoutSegment() === null ? null : <span data-open hidden />;
}
