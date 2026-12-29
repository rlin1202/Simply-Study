"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";

/** Any small file that is not a page. It only shows that the server can be reached. */
const PROBE = "/favicon.ico";

/** A refresh keeps what was typed, but it must not move things under someone's hands. */
function isBusy(): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return true;
  return document.activeElement?.matches("input, textarea, select, [contenteditable]") ?? false;
}

/**
 * For a page that the server wrote for one day. Loads it again once that day is over, so a tab
 * that stayed open overnight doesn't show yesterday as today.
 */
export function RefreshOnNewDay({ day, timeZone }: { day: string; timeZone: string }) {
  const { refresh } = useRouter();
  // Changes once a minute, so whatever stops a refresh now is tried again soon.
  const now = useNow();
  // At most one refresh for each day, or a computer with a wrong clock would never stop.
  const refreshedFor = useRef(day);

  useEffect(() => {
    if (now === null) return;
    const today = dayIn(timeZone, new Date(now));
    if (today <= day || today === refreshedFor.current || isBusy()) return;
    // When a refresh can't reach the server, Next.js loads the whole page instead, which ends on
    // the browser's error page. A computer that just woke up is often still offline.
    const probe = new AbortController();
    fetch(PROBE, { method: "HEAD", cache: "no-store", signal: probe.signal })
      .then(({ ok }) => {
        // A server in trouble answers too. Then this day's one refresh is kept for later.
        if (!ok || isBusy()) return;
        refreshedFor.current = today;
        refresh();
      })
      .catch(() => {});
    return () => probe.abort();
  }, [now, day, timeZone, refresh]);

  return null;
}
