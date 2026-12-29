"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

/**
 * Moves the keyboard focus to the new page after a link inside a page was followed.
 *
 * Next.js keeps the page that was left in the document, hidden, and the focused link with it. The
 * browser then drops the focus, and Tab starts at the top of the window or in the bottom bar.
 */
export function PageFocus() {
  return (
    <Suspense fallback={null}>
      <FocusOnNavigation />
    </Suspense>
  );
}

// On the page that the browser loaded, nothing had the focus, so there is nothing to give back.
// Read before React runs, because a quick click can leave that page before its effects do.
export const loadedPath = typeof window === "undefined" ? null : window.location.pathname;
let hasNavigated = false;

/** Lets the next page take the focus although the address stays the same, as after an error. */
export function expectNewPage() {
  hasNavigated = true;
}

function FocusOnNavigation() {
  const pathname = usePathname();
  const ref = useRef<HTMLSpanElement>(null);

  // Runs again when a loading screen gives way to the page, and when a hidden page comes back.
  useEffect(() => {
    hasNavigated ||= pathname !== loadedPath;
    if (!hasNavigated) return;
    // A link in the sidebar, or a field that the page chose itself, keeps the focus.
    const focused = document.activeElement;
    if (focused && focused !== document.body && focused.checkVisibility()) return;
    // Next.js decides where the page scrolls to.
    ref.current?.closest("main")?.focus({ preventScroll: true });
  }, [pathname]);

  return <span ref={ref} hidden />;
}
