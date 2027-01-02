import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { FoundNote, NoteSearch } from "@/db/queries/note-search";

const TIMEOUT_MS = 15_000;

export type SearchProblem = "signed-out" | "too-slow" | "failed";
/** What came back. Dates arrive as text. */
export type FoundItem = Omit<FoundNote, "lastEditedAt"> & { lastEditedAt: string };
export type SearchAnswer = { query: string } & (
  | (Omit<NoteSearch, "notes"> & { notes: FoundItem[] })
  | { problem: SearchProblem }
);

async function ask(query: string): Promise<SearchAnswer> {
  try {
    const response = await fetch(`/api/notes/search?${new URLSearchParams({ q: query })}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) return { query, ...(await response.json()) };
    if (response.status === 401) return { query, problem: "signed-out" };
    return { query, problem: response.status === 503 ? "too-slow" : "failed" };
  } catch {
    return { query, problem: "failed" };
  }
}

/**
 * Searches one at a time. Stopping the browser's request doesn't stop the database, so while an
 * answer is on its way only the newest query waits, and what was typed in between is never asked.
 *
 * `answer` can still be the one of an earlier query, so the list doesn't flash with every letter.
 * After an empty query it starts anew.
 */
export function useNoteSearch(query: string) {
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const wanted = useRef<{ query: string } | null>(null);
  const isAsking = useRef(false);
  // The next search is a new one, and would start with this answer. Next.js also keeps this page when a
  // note is opened from it, without the query, and coming back shows the answer at once.
  const isOpen = usePathname() === "/notes";
  if (isOpen && !query && answer) setAnswer(null);

  // Next.js hides a page that was left. Coming back runs this again, which shows what has changed.
  useEffect(() => {
    if (!query) return;
    wanted.current = { query };

    async function askAll() {
      if (isAsking.current) return;
      isAsking.current = true;
      while (wanted.current) {
        const current: { query: string } = wanted.current;
        const next = await ask(current.query);
        if (wanted.current !== current) continue;
        wanted.current = null;
        setAnswer(next);
      }
      isAsking.current = false;
    }
    void askAll();
    return () => {
      wanted.current = null;
    };
  }, [query, attempt]);

  return {
    answer: query ? answer : null,
    isSearching: query !== "" && answer?.query !== query,
    retry() {
      setAnswer(null);
      setAttempt((count) => count + 1);
    },
  };
}
