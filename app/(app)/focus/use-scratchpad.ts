import { useEffect, useState } from "react";

import { createScratchpadSaver, type SaveState } from "@/lib/focus/scratchpad-saver";

import { saveScratchpad } from "./actions";

/** Saves the scratchpad while typing, and at once when the page is hidden or left. */
export function useScratchpad(sessionId: string, initialText: string) {
  const [text, setTextState] = useState(initialText);
  const [state, setState] = useState<SaveState>("idle");
  // Created once: the panel gets a new key, and so new state, for each session.
  const [saver] = useState(() =>
    createScratchpadSaver({ save: (value) => saveScratchpad(sessionId, value), onState: setState }),
  );

  function setText(next: string) {
    setTextState(next);
    saver.change(next);
  }

  // Next.js hides a page that was left and shows it again later, so this can run more than once.
  useEffect(() => {
    void saver.start();
    const saveWhenHidden = () => {
      if (document.visibilityState === "hidden") void saver.flush();
    };
    document.addEventListener("visibilitychange", saveWhenHidden);
    return () => {
      document.removeEventListener("visibilitychange", saveWhenHidden);
      void saver.stop();
    };
  }, [saver]);

  return { text, setText, state };
}
