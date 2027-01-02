import { useEffect, useEffectEvent, useRef, useState } from "react";

/**
 * For a list that shows its first items and a "Show all" button. The button is gone after the press,
 * so `focusNext` gives the focus to one of the items. Only after a press: Next.js keeps a page that
 * you leave and runs its effects again when you come back, and the page would jump to that item.
 */
export function useShowAll(focusNext: () => void): [showsAll: boolean, showAll: () => void] {
  const [showsAll, setShowsAll] = useState(false);
  const wasPressed = useRef(false);
  const onShown = useEffectEvent(focusNext);
  useEffect(() => {
    if (wasPressed.current) onShown();
    wasPressed.current = false;
  }, [showsAll]);
  return [
    showsAll,
    () => {
      wasPressed.current = true;
      setShowsAll(true);
    },
  ];
}
