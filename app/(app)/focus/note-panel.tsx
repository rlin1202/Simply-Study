import { CircleAlertIcon, LoaderCircleIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { NoteFields } from "@/components/editor/note-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { actionError } from "@/lib/action-error";
import type { FocusNoteOption } from "@/lib/focus/note-options";

import { createFocusNote } from "./actions";
import { LinkSelect } from "./link-select";
import { useNote } from "./use-note";

/** Picks a page from Notes, and opens it for reading and writing while the timer runs. */
export function NotePanel({
  noteId,
  isNew,
  options,
  onChange,
  className,
}: {
  noteId: string | null;
  /** Whether the note may not exist yet, because "New note" opened it. */
  isNew: boolean;
  options: FocusNoteOption[];
  onChange: (noteId: string | null, isNew?: boolean) => void;
  className?: string;
}) {
  const id = useId();
  const [isCreating, setIsCreating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function create() {
    if (isCreating) return;
    setIsCreating(true);
    setProblem(null);
    try {
      const result = await createFocusNote();
      if ("refusal" in result) {
        setProblem(result.refusal);
      } else {
        onChange(result.noteId, true);
      }
    } catch (reason) {
      setProblem(
        actionError(reason, "The note couldn't be created. Check your connection and try again."),
      );
    } finally {
      setIsCreating(false);
    }
  }

  // A new note joins the list with its first save.
  const isListed = noteId === null || options.some((option) => option.id === noteId);
  return (
    <Card role="region" aria-label="Note" className={className}>
      {/* On a phone the button goes below, or it would take half of the note's name. */}
      <div className="flex items-end gap-2 max-sm:flex-col max-sm:items-stretch">
        <LinkSelect
          id={`${id}-note`}
          label="Note"
          none="No note"
          value={noteId}
          options={isListed ? options : [{ id: noteId, title: "Untitled note" }, ...options]}
          onChange={(next) => onChange(next)}
          className="flex-1"
        />
        <Button variant="outline" aria-busy={isCreating} onClick={create}>
          {isCreating ? (
            <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
          ) : (
            <PlusIcon aria-hidden />
          )}
          New note
        </Button>
      </div>
      {problem && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {problem}
        </Alert>
      )}
      {noteId && <OpenedNote key={noteId} id={noteId} isNew={isNew} />}
    </Card>
  );
}

const PROBLEMS = {
  missing: "This note no longer exists. Choose another one.",
  "signed-out": "You are signed out. Sign in again to open this note.",
  failed: "The note couldn't be loaded. Check your connection and try again.",
};

function OpenedNote({ id, isNew }: { id: string; isNew: boolean }) {
  const { loaded, retry } = useNote(id, isNew);
  if (!loaded) return <Skeleton className="min-h-80 flex-1" />;
  if ("note" in loaded) {
    return <NoteFields note={loaded.note} />;
  }
  return (
    <Alert variant="destructive">
      <CircleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>{PROBLEMS[loaded.problem]}</p>
        {loaded.problem === "failed" && (
          <Button variant="outline" className="text-foreground" onClick={retry}>
            Try again
          </Button>
        )}
        {loaded.problem === "signed-out" && (
          <Button variant="outline" className="text-foreground" asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        )}
      </div>
    </Alert>
  );
}
