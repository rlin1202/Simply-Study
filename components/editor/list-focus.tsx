"use client";

import { useEffect, useRef } from "react";

import { followUndo } from "@/lib/focus-after-undo";
import { focusFirst } from "@/lib/focus-first";

/** What Undo is bringing back to the list. The list can be another one by then, or not open at all. */
let returning: { id: string; focus: (id: string) => void } | null = null;

/**
 * Call this when Undo is pressed: the element with this id gets the focus, at once in an open note, and
 * else as soon as it is back in the list. Until then, or if no list is open, as during a search, it goes
 * to what had it before the message.
 */
export function focusOnReturn(id: string) {
  const focus = followUndo();
  focus(id);
  if (document.activeElement?.id === id) return;
  returning = { id, focus };
  const { activeElement } = document;
  // Sonner hands it on when its button loses it, but not when the message is gone.
  if (activeElement instanceof HTMLElement && activeElement.closest("[data-sonner-toaster]")) activeElement.blur();
  if (document.activeElement === document.body) {
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }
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
  // What was waiting when this list wasn't open yet belongs to another one.
  useEffect(stopWaiting, []);
  useEffect(() => {
    if (shown === last.current) return;
    last.current = shown;
    if (returning && document.getElementById(returning.id)) {
      returning.focus(returning.id);
    } else if (document.activeElement === document.body) {
      focusFirst(fallback);
    }
    // Also if it came back to another list, or it would take the focus at some later change.
    stopWaiting();
  }, [shown, fallback]);
  return null;
}
