import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * Tells a form whether it is still on the page. The answer to a save can arrive after the student
 * closed the form and opened it again. Closing "the form" then would close the new one and drop what
 * is typed in it, so a form that is gone leaves the page alone.
 */
export function useIsOpen(): () => boolean {
  const isOpen = useRef(false);
  useLayoutEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return useCallback(() => isOpen.current, []);
}
