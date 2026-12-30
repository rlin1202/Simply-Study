import { useEffect, useRef, useState } from "react";

/** The top bar covers this much of the window, and an element that only touches it counts as in view. */
const TOP_BAR = 48 + 1;

/** Whether the element has scrolled out of view at the top, under the top bar. */
export function useIsAboveView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [isAbove, setIsAbove] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      // An element below the window is out of view too.
      (entries) => {
        const { isIntersecting, boundingClientRect } = entries[entries.length - 1];
        setIsAbove(!isIntersecting && boundingClientRect.top < TOP_BAR);
      },
      { rootMargin: `-${TOP_BAR}px 0px 0px` },
    );
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, isAbove] as const;
}
