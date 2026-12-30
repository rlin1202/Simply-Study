import { useEffect, useSyncExternalStore } from "react";

import type { Reminder } from "@/db/queries/own-reminders";

/** What the server said, and when. */
export type LoadedReminders = { reminders: Reminder[]; loadedAt: Date };
type Shared = { loaded: LoadedReminders | null; dueCount: number };

/**
 * What the parts of the page tell each other. The layout shows messages and the menu, and isn't
 * rendered again when the student opens another page. So a page that loaded the reminders again hands
 * them on, or a message would come for one that was deleted on another device.
 */
const NOTHING: Shared = { loaded: null, dueCount: 0 };
let shared = NOTHING;
const listeners = new Set<() => void>();

function change(next: Partial<Shared>) {
  shared = { ...shared, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function setDueCount(dueCount: number) {
  if (dueCount !== shared.dueCount) change({ dueCount });
}

export const useDueCount = (): number =>
  useSyncExternalStore(subscribe, () => shared.dueCount, () => 0);

/** The reminders that were saved in this tab and that no message was considered for yet. */
const savedHere = new Set<string>();
export const noteSaved = (id: string) => void savedHere.add(id);
/** Whether it was saved in this tab. True only once, so its next times get their messages. */
export const takeSaved = (id: string): boolean => savedHere.delete(id);

/** After signing out, nothing may be left for the next student. */
export function forgetReminders() {
  savedHere.clear();
  change(NOTHING);
}

/** Hands reminders that were loaded again to the layout, unless it already has newer ones. */
export function shareReminders(loaded: LoadedReminders) {
  if (!shared.loaded || shared.loaded.loadedAt < loaded.loadedAt) change({ loaded });
}

export function useShareReminders(loaded: LoadedReminders) {
  useEffect(() => shareReminders(loaded), [loaded]);
}

/** The newer ones of `own` and what a page has handed on. */
export function useLatestReminders(own: LoadedReminders): Reminder[] {
  const other = useSyncExternalStore(subscribe, () => shared.loaded, () => null);
  return (other && other.loadedAt > own.loadedAt ? other : own).reminders;
}
