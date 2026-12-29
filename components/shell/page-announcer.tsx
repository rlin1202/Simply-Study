"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { loadedPath } from "./page-focus";

/** The titles arrive a moment after the page. */
const WAIT_MS = 250;
const MAX_TRIES = 20;

/**
 * Tells screen readers which page opened, once its title is there.
 *
 * Next.js announces pages too, but it reads the title too early. It then says the heading, which
 * is "Notes" for every note, or nothing at all between two notes. This one adds the real title and
 * stays silent when Next.js already had it right.
 */
export function PageAnnouncer() {
  return (
    <Suspense fallback={null}>
      <Announcer />
    </Suspense>
  );
}

const announcedByNext = () =>
  document.querySelector("next-route-announcer")?.shadowRoot?.textContent ?? "";

function Announcer() {
  const pathname = usePathname();
  const lastPath = useRef(loadedPath);
  const [title, setTitle] = useState("");

  useEffect(() => {
    // A screen reader reads the title of the first page by itself.
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (document.title === "" && tries < MAX_TRIES) return;
      clearInterval(timer);
      setTitle(document.title === announcedByNext() ? "" : document.title);
    }, WAIT_MS);
    return () => clearInterval(timer);
  }, [pathname]);

  return (
    <p role="status" aria-live="polite" className="sr-only">
      {title}
    </p>
  );
}
