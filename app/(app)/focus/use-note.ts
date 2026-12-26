import { useEffect, useState } from "react";

import type { OpenNote } from "@/db/queries/notes";

const TIMEOUT_MS = 15_000;

type Problem = "missing" | "signed-out" | "failed";
type Loaded = { id: string } & ({ note: OpenNote } | { problem: Problem });

async function fetchNote(id: string, signal: AbortSignal): Promise<Loaded> {
  const response = await fetch(`/api/notes/${id}`, {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
  });
  if (response.ok) return { id, note: await response.json() };
  if (response.status === 401) return { id, problem: "signed-out" };
  return { id, problem: response.status === 404 ? "missing" : "failed" };
}

/** Loads a note. Returns null until there is an answer. */
export function useNote(id: string) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Next.js hides a page that was left. Coming back runs this again, which picks up changes that
  // the student made to the note on another page.
  useEffect(() => {
    const leaving = new AbortController();
    fetchNote(id, leaving.signal)
      .catch((): Loaded => ({ id, problem: "failed" }))
      .then((next) => {
        if (leaving.signal.aborted) return;
        // A note that is already open stays open: it may hold text that is not saved yet.
        setLoaded((last) =>
          "problem" in next && last?.id === id && "note" in last ? last : next,
        );
      });
    return () => leaving.abort();
  }, [id, attempt]);

  function retry() {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }

  return { loaded: loaded?.id === id ? loaded : null, retry };
}
