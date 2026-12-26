"use client";

import { WithPathname } from "./nav-links";

/**
 * Exists on the Focus page only. Together with the session's own `data-focus-session` it turns on
 * the `focus-mode` variant in globals.css, which hides the navigation. CSS decides, so the shell
 * stays static and the page needs no saved setting.
 *
 * The session alone is not enough: Next.js keeps a page that was left in the document, hidden.
 */
export function FocusPageMarker() {
  return (
    <WithPathname>
      {(pathname) => pathname === "/focus" && <span data-focus-page hidden />}
    </WithPathname>
  );
}
