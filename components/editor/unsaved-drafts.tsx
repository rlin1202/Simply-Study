"use client";

import { CircleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { backupKey, backupPlaces, type DocumentKind, readBackup, usualPlace } from "@/lib/autosave/backup-key";
import { NOT_CREATED } from "@/lib/autosave/types";

const HREFS: Record<DocumentKind, string> = { note: "/notes", "journal entry": "/journal" };

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** The address of a text that only this browser has, or null. O(keys in this browser's storage). */
function findDraft(kind: DocumentKind, blank: { id: string }[], owner: string): string | null {
  try {
    const old = blank.find(({ id }) => backupPlaces(backupKey(kind, id)).some((place) => localStorage.getItem(place) !== null));
    if (old) return `${HREFS[kind]}/${old.id}`;

    const prefix = backupKey(kind, "");
    for (const place of Object.keys(localStorage)) {
      const key = usualPlace(place);
      if (!key.startsWith(prefix)) continue;
      const backup = readBackup(localStorage.getItem(place));
      if (backup?.version !== NOT_CREATED || backup.owner !== owner) continue;
      const extra = (["folder", "session"] as const)
        .map((name) => (backup[name] ? `&${name}=${encodeURIComponent(backup[name])}` : ""))
        .join("");
      return `${HREFS[kind]}/${key.slice(prefix.length)}?new=${backup.day ?? ""}${extra}`;
    }
  } catch {
    // The browser blocks its storage, so there is nothing in it either.
  }
  return null;
}

/**
 * The lists show what the server has. A note or an entry that was started offline is not among that,
 * and only this browser knows of it. Opening it saves the text. `blank` are the ones from when opening
 * a new one already created it.
 */
export function UnsavedDrafts({
  blank,
  kind,
  owner,
}: {
  blank: { id: string }[];
  kind: DocumentKind;
  /** Students can share a browser, and each one is told about their own text only. */
  owner: string;
}) {
  const href = useSyncExternalStore(
    subscribe,
    () => findDraft(kind, blank, owner),
    () => null,
  );
  if (!href) return null;
  return (
    <Alert className="mb-4">
      <CircleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>This browser has text of a new {kind} that isn&apos;t saved yet.</p>
        <Button asChild variant="outline">
          <Link href={href}>Open and save it</Link>
        </Button>
      </div>
    </Alert>
  );
}
