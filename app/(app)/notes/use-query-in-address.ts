import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { MAX_QUERY_LENGTH } from "@/lib/notes/search";

/** Long enough that a word is mostly typed in one go. */
const PAUSE_MS = 300;

/**
 * What is typed in the search field, and the query, which follows after a short pause. The query is
 * in the address, so a reload and Back from a note keep it. It adds no step to the history, or Back
 * would undo one word at a time.
 */
export function useQueryInAddress() {
  const query = (useSearchParams()?.get("q") ?? "").slice(0, MAX_QUERY_LENGTH).trim();
  const [text, setText] = useState(query);
  // The address also changes when a link or Back leads somewhere else, and the field has to follow.
  // `written` is what this hook has put there itself, and then the field is already further.
  const [seen, setSeen] = useState(query);
  const [written, setWritten] = useState<string[]>([]);
  if (query !== seen) {
    setSeen(query);
    if (!written.includes(query)) setText(query);
    setWritten(written.slice(written.indexOf(query) + 1 || written.length));
  } else if (written.at(-1) === query) {
    // "a", nothing and "a" again can come as one change, which is none.
    setWritten([]);
  }

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // After leaving, it would change the address of the next page.
  useEffect(() => () => clearTimeout(timer.current), []);

  function write(next: string) {
    clearTimeout(timer.current);
    const params = new URLSearchParams(window.location.search);
    const q = next.trim();
    if (q === (params.get("q") ?? "")) return;
    if (q) params.set("q", q);
    else params.delete("q");
    setWritten((last) => [...last, q]);
    const search = params.toString();
    window.history.replaceState(null, "", search ? `/notes?${search}` : "/notes");
  }

  return {
    text,
    query,
    change(next: string) {
      setText(next);
      clearTimeout(timer.current);
      // An empty field shows the notes at once.
      if (next.trim()) timer.current = setTimeout(write, PAUSE_MS, next);
      else write("");
    },
    /** For Enter: without the pause. */
    searchNow: () => write(text),
  };
}
