import { useSyncExternalStore } from "react";

/**
 * How many reminders are due, for the links to them. The layout knows it, and the menu on a phone
 * is part of each page, so there is no component above both that could hand it down.
 */
let count = 0;
const listeners = new Set<() => void>();

export function setDueCount(next: number) {
  if (next === count) return;
  count = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useDueCount = (): number => useSyncExternalStore(subscribe, () => count, () => 0);
