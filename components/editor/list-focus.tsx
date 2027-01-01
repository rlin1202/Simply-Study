"use client";

import { useEffect, useRef } from "react";

import { followUndo } from "@/lib/focus-after-undo";
import { focusFirst } from "@/lib/focus-first";

/** What Undo is bringing back to the list. The list can be another one by then, or not open at all. */
let returning: { id: string; focus: (id: string) => void } | null = null;

/** Call this when Undo is pressed: the element with this id gets the focus as soon as it is back. */
export function focusOnReturn(id: string) {
  returning = { id, focus: followUndo() };
}

/** Undo has failed, so nothing comes back. */
export function stopWaiting() {
  returning = null;
}

/**
 * For a list whose buttons can take away what they belong to. When that had the focus, `fallback` gets
 * it. `shown` is different whenever the list is.
 */
export function ListFocus({ shown, fallback }: { shown: string; fallback: string }) {
  const last = useRef(shown);
  useEffect(() => {
    if (shown === last.current) return;
    last.current = shown;
    if (returning && document.getElementById(returning.id)) {
      returning.focus(returning.id);
      returning = null;
    } else if (document.activeElement === document.body) {
      focusFirst(fallback);
    }
  }, [shown, fallback]);
  return null;
}
