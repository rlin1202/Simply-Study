import { useSyncExternalStore } from "react";

/*
 * Which note is open beside the timer. Only this browser needs to know, so it is not in the
 * database. It names the session, so an old note never opens in a new session or for someone else
 * who uses the same browser.
 */

const STORAGE_KEY = "simply-study:focus-note";

type OpenNote = { sessionId: string; noteId: string | null };

/** Wins over localStorage, which can be blocked, and which other tabs write to as well. */
let latest: OpenNote | null = null;
const listeners = new Set<() => void>();

export function rememberOpenNote(sessionId: string, noteId: string | null): void {
  latest = { sessionId, noteId };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(latest));
  } catch {
    // The note still opens. It is only forgotten when the page is loaded again.
  }
  for (const listener of listeners) listener();
}

export function recallOpenNote(sessionId: string): string | null {
  if (latest?.sessionId === sessionId) return latest.noteId;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof stored !== "object" || !stored) return null;
    if (!("sessionId" in stored) || stored.sessionId !== sessionId) return null;
    return "noteId" in stored && typeof stored.noteId === "string" ? stored.noteId : null;
  } catch {
    return null;
  }
}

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
