import { useEffect } from "react";

/**
 * The browser asks before the page is closed or loaded again. Next.js sends actions one after the
 * other, so the ones that still wait would be lost without a word, and so would a form that is half
 * filled in. Safari on iPhone never asks.
 */
export function useLeaveWarning(wouldLoseSomething: boolean) {
  useEffect(() => {
    if (!wouldLoseSomething) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [wouldLoseSomething]);
}
