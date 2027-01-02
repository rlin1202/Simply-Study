import { useCallback, useState } from "react";

/**
 * Runs an action and says whether it is still at work. Not with `useTransition`: React holds back
 * every other transition until an action in one has ended, and opening a page is one too. A click on
 * another page would then do nothing until the answer arrives, and what the action does at its end
 * would happen first, such as opening the list.
 *
 * Use this for an action that ends with another page, or that the student doesn't wait for.
 */
export function useBackgroundAction(): [isRunning: boolean, run: (action: () => Promise<void>) => void] {
  const [running, setRunning] = useState(0);
  const run = useCallback((action: () => Promise<void>) => {
    setRunning((before) => before + 1);
    void action().finally(() => setRunning((before) => before - 1));
  }, []);
  return [running > 0, run];
}
