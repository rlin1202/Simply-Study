import { useEffect, useRef, useState } from "react";

import { isAppUpdated } from "@/lib/action-error";
import { MAX_SCRATCHPAD_LENGTH } from "@/lib/focus/limits";
import { createScratchpadBackup, type ScratchpadBackup } from "@/lib/focus/scratchpad-backup";
import { createScratchpadSaver, type SaveState } from "@/lib/focus/scratchpad-saver";

import { saveScratchpad } from "./actions";
import { useFocusMemory, type FocusMemory } from "./focus-memory";

/** Tells an update of the app, which only a reload can solve, apart from a lost connection. */
async function save(sessionId: string, text: string, backup: ScratchpadBackup, memory: FocusMemory | null) {
  // The field takes no more than that, but two texts that were put together can be longer.
  if (text.length > MAX_SCRATCHPAD_LENGTH) return "too-long";
  try {
    const answer = await saveScratchpad(sessionId, text);
    if (answer === "saved") {
      backup.saved(text);
      memory?.rememberScratchpad(sessionId, text);
    }
    if (answer === "ended") backup.remove();
    return answer;
  } catch (error) {
    if (isAppUpdated(error)) return "app-updated";
    throw error;
  }
}

/**
 * Saves the scratchpad while typing, and at once when the page is hidden or left. Until the server
 * has the text, this browser keeps it too.
 */
export function useScratchpad(sessionId: string, initialText: string) {
  const memory = useFocusMemory();
  const [text, setTextState] = useState(initialText);
  const [state, setState] = useState<SaveState>("idle");
  const [isRestored, setIsRestored] = useState(false);
  const [isTyped, setIsTyped] = useState(false);
  // Created once: the panel gets a new key, and so new state, for each session.
  const [backup] = useState(() => createScratchpadBackup(sessionId, initialText));
  const [saver] = useState(() =>
    createScratchpadSaver({ save: (value) => save(sessionId, value, backup, memory), onState: setState }),
  );

  function setText(next: string) {
    setTextState(next);
    setIsTyped(true);
    backup.write(next);
    saver.change(next);
  }

  // After the first render, because the server's HTML can't know what this browser has kept.
  const hasLooked = useRef(false);
  useEffect(() => {
    if (hasLooked.current) return;
    hasLooked.current = true;
    memory?.rememberScratchpad(sessionId, initialText);
    const restored = backup.restore();
    if (restored === initialText) return;
    // Runs before anything can be typed.
    queueMicrotask(() => {
      setTextState(restored);
      setIsRestored(true);
      backup.write(restored);
      saver.change(restored);
    });
  }, [backup, saver, memory, sessionId, initialText]);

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

  return {
    text,
    setText,
    state,
    isRestored,
    /** Whether this tab has anything to save. If not, another one can have a newer text. */
    isChanged: isTyped || isRestored,
    forget: backup.remove,
  };
}
