import { useEffect, useRef } from "react";

import { focusFirst } from "@/lib/focus-first";

/** Focuses `id` when the list gets longer or shorter and takes the focused element with it. */
export function useFocusFallback(listLength: number, id: string) {
  const lastLength = useRef(listLength);
  useEffect(() => {
    const isFocusLost = document.activeElement === document.body;
    if (listLength !== lastLength.current && isFocusLost) focusFirst(id);
    lastLength.current = listLength;
  }, [listLength, id]);
}
