import { useEffect } from "react";

/**
 * The browser asks before the page is closed or loaded again. Next.js sends actions one after the
 * other, so the ones that still wait would be lost without a word. Safari on iPhone never asks.
 */
export function useLeaveWarning(isSaving: boolean) {
  useEffect(() => {
    if (!isSaving) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isSaving]);
}
