import { useSyncExternalStore } from "react";

/*
 * Which note is open beside the timer. Only this browser needs to know, so it is not in the
 * database. It names the session, so an old note never opens in a new session or for someone else
 * who uses the same browser.
 */

const STORAGE_KEY = "simply-study:focus-note";

/** `isNew` marks a note that "New note" opened here. It exists only once something is typed in it. */
type OpenNote = { sessionId: string; noteId: string | null; isNew?: boolean };

/** Wins over localStorage, which can be blocked, and which other tabs write to as well. */
let latest: OpenNote | null = null;
const listeners = new Set<() => void>();

export function rememberOpenNote(sessionId: string, noteId: string | null, isNew = false): void {
  latest = { sessionId, noteId, isNew };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(latest));
  } catch {
    // The note still opens. It is only forgotten when the page is loaded again.
  }
  for (const listener of listeners) listener();
}

function recall(sessionId: string): OpenNote | null {
  if (latest?.sessionId === sessionId) return latest;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof stored !== "object" || !stored) return null;
    if (!("sessionId" in stored) || stored.sessionId !== sessionId) return null;
    if (!("noteId" in stored) || typeof stored.noteId !== "string") return null;
    return { sessionId, noteId: stored.noteId, isNew: "isNew" in stored && stored.isNew === true };
  } catch {
    return null;
  }
}

export const recallOpenNote = (sessionId: string): string | null => recall(sessionId)?.noteId ?? null;
export const isOpenNoteNew = (sessionId: string): boolean => recall(sessionId)?.isNew ?? false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The id of the note that is open in this session, or null. The server never knows it. */
export function useOpenNoteId(sessionId: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => recallOpenNote(sessionId),
    () => null,
  );
}

/** Whether that note may not exist yet. */
export function useIsOpenNoteNew(sessionId: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isOpenNoteNew(sessionId),
    () => false,
  );
}
