import { useCallback, useEffect, useRef, useState } from "react";

import { saveScratchpad } from "./actions";

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5_000;

export type SaveState = "idle" | "saving" | "saved" | "retrying" | "ended";

/** Saves the scratchpad shortly after typing stops, and when the page is hidden or left. */
export function useScratchpad(sessionId: string, initialText: string) {
  const [text, setTextState] = useState(initialText);
  const [state, setState] = useState<SaveState>("idle");
  // Text that the server does not have yet. A ref, because timers need the newest value.
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = useCallback(async function attempt() {
    clearTimeout(timer.current);
    const saving = unsaved.current;
    if (saving === null) return;
    // Claimed now, so that hiding the page during a save does not send the same text again.
    unsaved.current = null;
    try {
      const isActive = await saveScratchpad(sessionId, saving);
      // If more was typed meanwhile, its own save reports the result.
      if (unsaved.current === null) setState(isActive ? "saved" : "ended");
    } catch {
      unsaved.current ??= saving;
      setState("retrying");
      clearTimeout(timer.current);
      timer.current = setTimeout(attempt, RETRY_DELAY_MS);
    }
  }, [sessionId]);

  function setText(next: string) {
    setTextState(next);
    setState("saving");
    unsaved.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY_MS);
  }

  useEffect(() => {
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") void save();
    };
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", saveWhenHidden);
      void save();
    };
  }, [save]);

  return { text, setText, state };
}
