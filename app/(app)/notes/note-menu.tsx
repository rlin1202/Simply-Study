"use client";

import { cn } from "cn";
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  EllipsisIcon,
  FolderInputIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/editor/delete-button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { focusOnReturn, stopWaiting } from "@/components/editor/list-focus";
import { offerUndo } from "@/components/editor/undo-delete";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NoteFolder } from "@/db/queries/note-folders";
import type { NotePlace } from "@/db/queries/notes";
import { actionError } from "@/lib/action-error";
import type { UndoDelete } from "@/lib/autosave/autosaver";
import { focusFirst } from "@/lib/focus-first";

import { deleteNoteAction } from "./actions";
import { MoveDialog } from "./move-dialog";
import { organizeNoteAction, restoreNoteAction } from "./organize-actions";
import { CURRENT_VIEW_ID } from "./view";

const UNDO_TIME = 10_000;
const NOT_SAVED = "That didn't save. Check your connection and try again.";

export const noteMenuId = (noteId: string) => `note-menu-${noteId}`;

async function organize(noteId: string, change: Partial<NotePlace>): Promise<string | null> {
  try {
    const result = await organizeNoteAction(noteId, change);
    return result.ok ? null : result.error;
  } catch (reason) {
    return actionError(reason, NOT_SAVED);
  }
}

/** Resolves to what went wrong, or null. */
export async function restoreNote(noteId: string): Promise<string | null> {
  const problem = await organize(noteId, { isArchived: false });
  if (!problem) toast.success("Note restored");
  return problem;
}

/**
 * Deletes the note and offers to undo it. An open editor passes `saver.delete`, so that it stops saving
 * and Undo can start it again.
 */
export async function deleteNote(
  noteId: string,
  deleteWith: (onServer: () => Promise<void>) => Promise<UndoDelete | null>,
) {
  let wasSaved = false;
  const editor = await deleteWith(async () => {
    wasSaved = await deleteNoteAction(noteId);
  });
  offerUndo({
    name: "Note",
    wasSaved,
    editor,
    restore: () => restoreNoteAction(noteId),
    focusId: noteMenuId(noteId),
  });
}

/** Pin, move, archive and delete. */
export function NoteMenu({
  noteId,
  title,
  place,
  folders,
  isCreated = true,
  deleteOpenNote,
}: {
  noteId: string;
  /** For a screen reader, which hears this button for every card. */
  title: string;
  place: NotePlace;
  folders: NoteFolder[];
  /** Until the first save there is nothing to pin, move or archive. */
  isCreated?: boolean;
  /**
   * For an open note: deletes it and leaves its page. From 640px its bar has a button for that, and on
   * a phone there is only room for one of them.
   */
  deleteOpenNote?: () => Promise<void>;
}) {
  const { folderId, isPinned, isArchived } = place;
  const router = useRouter();
  const id = noteMenuId(noteId);
  const [open, setOpen] = useState<"move" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Next.js keeps a page that you leave, so an open dialog would still be there on return.
  useLayoutEffect(
    () => () => {
      setOpen(null);
      setProblem(null);
    },
    [],
  );

  // Pinning moves the card, and the browser drops the focus of an element that is moved.
  const lastPin = useRef(isPinned);
  useEffect(() => {
    if (lastPin.current !== isPinned && document.activeElement === document.body) focusFirst(id);
    lastPin.current = isPinned;
  }, [isPinned, id]);

  async function change(next: Partial<NotePlace>, done: () => void) {
    const failure = await organize(noteId, next);
    if (failure) setProblem(failure);
    else done();
  }

  function archive() {
    void change({ isArchived: true }, () =>
      toast.success("Note archived", {
        duration: UNDO_TIME,
        action: {
          label: "Undo",
          onClick: async () => {
            focusOnReturn(id);
            const failure = await restoreNote(noteId);
            if (!failure) return;
            stopWaiting();
            toast.error(`The note is still archived. ${failure}`, { duration: UNDO_TIME });
          },
        },
      }),
    );
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button id={id} variant="ghost" size="icon" aria-label={`Actions for ${title}`}>
            <EllipsisIcon aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" aria-labelledby={id}>
          {/* A pin counts for nothing among archived notes. */}
          {!isArchived && (
            <DropdownMenuItem
              disabled={!isCreated}
              onSelect={() =>
                void change({ isPinned: !isPinned }, () =>
                  toast.success(isPinned ? "Note unpinned" : "Note pinned"),
                )
              }
            >
              {isPinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
              {isPinned ? "Unpin" : "Pin"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem disabled={!isCreated} onSelect={() => setOpen("move")}>
            <FolderInputIcon aria-hidden />
            Move to folder
          </DropdownMenuItem>
          {isArchived ? (
            <DropdownMenuItem
              onSelect={() => void restoreNote(noteId).then((failure) => failure && setProblem(failure))}
            >
              <ArchiveRestoreIcon aria-hidden />
              Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem disabled={!isCreated} onSelect={archive}>
              <ArchiveIcon aria-hidden />
              Archive
            </DropdownMenuItem>
          )}
          <DropdownMenuItem className={cn(deleteOpenNote && "sm:hidden")} onSelect={() => setOpen("delete")}>
            <Trash2Icon aria-hidden />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {open === "move" && (
        <MoveDialog
          folders={folders}
          folderId={folderId}
          onMove={async (folder) => {
            const failure = await organize(noteId, { folderId: folder?.id ?? null });
            if (failure) return failure;
            toast.success(folder ? `Moved to ${folder.name}` : "Taken out of its folder");
            return null;
          }}
          onClose={() => setOpen(null)}
          returnFocus={() => focusFirst(id, CURRENT_VIEW_ID)}
        />
      )}
      <DeleteDialog
        noun="note"
        isOpen={open === "delete"}
        onOpenChange={(isOpen) => setOpen(isOpen ? "delete" : null)}
        returnFocus={(isDeleted) => {
          if (isDeleted && deleteOpenNote) focusFirst("main-content");
          else focusFirst(id, CURRENT_VIEW_ID);
        }}
        onDelete={
          deleteOpenNote ??
          (async () => {
            await deleteNote(noteId, (onServer) => onServer().then(() => null));
            router.refresh();
          })
        }
      />
      {/* A dialog, because a card has no room for it. */}
      {problem && (
        <AlertDialog open onOpenChange={() => setProblem(null)}>
          <AlertDialogContent
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              focusFirst(id, CURRENT_VIEW_ID);
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Nothing was changed</AlertDialogTitle>
              <AlertDialogDescription>{problem}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>OK</AlertDialogCancel>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
