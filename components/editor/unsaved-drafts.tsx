"use client";

import { CircleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { backupKey, type DocumentKind } from "@/lib/autosave/backup-key";

const HREFS: Record<DocumentKind, string> = { note: "/notes", "journal entry": "/journal" };

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const hasBackup = (kind: DocumentKind, id: string) => {
  try {
    return localStorage.getItem(backupKey(kind, id)) !== null;
  } catch {
    return false;
  }
};

/**
 * The lists leave blank notes and entries out. One that was typed in offline is blank for the server
 * too, and only this browser knows better. Opening it saves the text.
 */
export function UnsavedDrafts({ blank, kind }: { blank: { id: string }[]; kind: DocumentKind }) {
  const id = useSyncExternalStore(
    subscribe,
    () => blank.find(({ id }) => hasBackup(kind, id))?.id ?? null,
    () => null,
  );
  if (!id) return null;
  return (
    <Alert className="mb-4">
      <CircleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>This browser has text of a new {kind} that isn&apos;t saved yet.</p>
        <Button asChild variant="outline">
          <Link href={`${HREFS[kind]}/${id}`}>Open and save it</Link>
        </Button>
      </div>
    </Alert>
  );
}
