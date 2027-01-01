"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

/** The titles arrive a moment after the page. */
const WAIT_MS = 250;
const MAX_TRIES = 20;

/** The pages that have a title of their own. In Notes, each folder is one. */
function titledPage(pathname: string, params: URLSearchParams | null): string {
  if (pathname !== "/notes") return pathname;
  return `/notes ${params?.get("folder") ?? params?.get("view") ?? ""}`;
}

// Read before React runs, because a quick click can leave that page before its effects do.
const loadedPage =
  typeof window === "undefined"
    ? null
    : titledPage(window.location.pathname, new URLSearchParams(window.location.search));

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
  const page = titledPage(usePathname(), useSearchParams());
  const lastPage = useRef(loadedPage);
  const [title, setTitle] = useState("");

  useEffect(() => {
    // A screen reader reads the title of the first page by itself.
    if (lastPage.current === page) return;
    lastPage.current = page;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (document.title === "" && tries < MAX_TRIES) return;
      clearInterval(timer);
      setTitle(document.title === announcedByNext() ? "" : document.title);
    }, WAIT_MS);
    return () => clearInterval(timer);
  }, [page]);

  return (
    <p role="status" aria-live="polite" className="sr-only">
      {title}
    </p>
  );
}
