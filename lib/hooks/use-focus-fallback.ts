import { useEffect, useRef } from "react";

import { focusFirst } from "@/lib/focus-first";

/** Focuses the first visible one of `ids` when the list gets longer or shorter and takes the focused element with it. */
export function useFocusFallback(listLength: number, ...ids: string[]) {
  // One string, because a new array on every render would run the effect every time.
  const candidates = ids.join(" ");
  const lastLength = useRef(listLength);
  useEffect(() => {
    const isFocusLost = document.activeElement === document.body;
    if (listLength !== lastLength.current && isFocusLost) focusFirst(...candidates.split(" "));
    lastLength.current = listLength;
  }, [listLength, candidates]);
}
