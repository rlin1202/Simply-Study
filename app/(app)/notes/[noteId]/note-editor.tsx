"use client";

import { ArchiveIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { DeleteButton } from "@/components/editor/delete-button";
import { DocumentPage, PAPER_TEXT } from "@/components/editor/document-page";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveState } from "@/components/editor/status-bar";
import { TitleField } from "@/components/editor/title-field";
import { noteToText, useNoteDraft } from "@/components/editor/use-note-draft";
import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { NoteFolder } from "@/db/queries/note-folders";
import type { NotePlace, OpenNote } from "@/db/queries/notes";
import { NOT_CREATED } from "@/lib/autosave/types";
import { focusFirst } from "@/lib/focus-first";

import { deleteNoteAction } from "../actions";
import { NoteMenu, noteMenuId, restoreNote } from "../note-menu";
import { NOTES } from "./section";

export function NoteEditor({
  note,
  place,
  folders,
}: {
  note: OpenNote;
  place: NotePlace;
  folders: NoteFolder[];
}) {
  const router = useRouter();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<TextHandle>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useNoteDraft(note, titleRef, place.folderId);
  const { draft } = state;
  const text = useTextEditor({
    ref: bodyRef,
    value: draft.bodyMd,
    onChange: (bodyMd) => saver.change({ ...saver.getState().draft, bodyMd }),
    placeholder: "Start writing",
    attributes: PAPER_TEXT,
  });
  async function remove() {
    await saver.delete(() => deleteNoteAction(note.id));
    router.replace(NOTES.href);
    router.refresh();
  }

  return (
    <DocumentPage
      section={NOTES}
      bar={
        <>
          {/* A phone has no room for it, and the title is right below. */}
          <h1 dir="auto" className="min-w-0 truncate text-base font-extrabold max-lg:sr-only">
            {draft.title || "Untitled note"}
          </h1>
          <div className="ml-auto flex min-w-0 items-center gap-2 lg:shrink-0">
            <SaveState state={state} problemRef={problemRef} />
            <NoteMenu
              noteId={note.id}
              title={draft.title || "Untitled note"}
              place={place}
              folders={folders}
              isCreated={note.version !== NOT_CREATED}
              deleteOpenNote={remove}
            />
            <div className="max-sm:hidden">
              <DeleteButton noun="note" onDelete={remove} />
            </div>
          </div>
        </>
      }
      toolbar={<TextToolbar editor={text} />}
      notice={
        <>
          <SaveProblem
            ref={problemRef}
            state={state}
            saver={saver}
            noun="note"
            kind="notes"
            toText={noteToText}
            textRef={bodyRef}
          />
          {place.isArchived && <ArchivedNotice noteId={note.id} />}
        </>
      }
    >
      <TitleField
        ref={titleRef}
        value={draft.title}
        onChange={(title) => saver.change({ ...draft, title })}
        onEnter={() => bodyRef.current?.focus()}
      />
      <TextArea editor={text} value={draft.bodyMd} className="leading-7" />
    </DocumentPage>
  );
}

function ArchivedNotice({ noteId }: { noteId: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [isRestoring, startRestoring] = useTransition();

  function restore() {
    if (isRestoring) return;
    setProblem(null);
    startRestoring(async () => {
      // This button goes away with the message.
      const failure = await restoreNote(noteId);
      if (failure) setProblem(failure);
      else focusFirst(noteMenuId(noteId));
    });
  }

  return (
    <Alert className="sm:items-center sm:[&>svg]:mt-0">
      <ArchiveIcon aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        <p>This note is archived. You can still change it.</p>
        <Button variant="outline" aria-busy={isRestoring} onClick={restore}>
          Restore
        </Button>
        {problem && (
          <p role="alert" className="w-full text-status-danger">
            {problem}
          </p>
        )}
      </div>
    </Alert>
  );
}
