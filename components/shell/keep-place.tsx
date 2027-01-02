"use client";

import { useLayoutEffect } from "react";

import { navigationApi } from "@/lib/navigation-api";

/** Where each step of the history was scrolled to, by its key. */
const places = new Map<string, number>();

/**
 * Put this in a long list that leads to pages of its own. Going back to the list then shows the same
 * place in it.
 *
 * Browsers do that themselves, but only if the list is there at once. After something was saved, it
 * has to load again, and at that moment the page is too short to scroll.
 */
export function KeepPlace() {
  useLayoutEffect(() => {
    const step = () => navigationApi()?.currentEntry?.key;
    const key = step();
    const place = key && places.get(key);
    if (place) window.scrollTo(0, place);

    const remember = () => {
      // The next page is already open when it scrolls to its top.
      if (key && step() === key) places.set(key, window.scrollY);
    };
    // Someone can scroll in the list that the server sent before this runs for the first time.
    remember();
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, []);
  return null;
}
