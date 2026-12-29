"use client";

import { useRouter } from "next/navigation";
import { useId, useRef } from "react";

import { BodyField } from "@/components/editor/body-field";
import { DeleteButton } from "@/components/editor/delete-button";
import { DocumentPage } from "@/components/editor/document-page";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveState } from "@/components/editor/status-bar";
import { TitleField } from "@/components/editor/title-field";
import { noteToText, useNoteDraft } from "@/components/editor/use-note-draft";
import type { OpenNote } from "@/db/queries/notes";

import { deleteNoteAction } from "../actions";
import { NOTES } from "./section";

export function NoteEditor({ note }: { note: OpenNote }) {
  const router = useRouter();
  const id = useId();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useNoteDraft(note, titleRef);
  const { draft } = state;

  return (
    <DocumentPage
      section={NOTES}
      bar={
        <>
          {/* A phone has no room for it, and the title is right below. */}
          <h1 className="min-w-0 truncate text-base font-extrabold max-lg:sr-only">
            {draft.title || "Untitled note"}
          </h1>
          <div className="ml-auto flex min-w-0 items-center gap-2 lg:shrink-0">
            <SaveState state={state} problemRef={problemRef} />
            <DeleteButton
              noun="note"
              onDelete={async () => {
                await deleteNoteAction(note.id);
                saver.discard();
                router.replace(NOTES.href);
                router.refresh();
              }}
            />
          </div>
        </>
      }
      notice={
        <SaveProblem
          ref={problemRef}
          state={state}
          saver={saver}
          noun="note"
          toText={noteToText}
          textRef={bodyRef}
        />
      }
    >
      <TitleField
        ref={titleRef}
        value={draft.title}
        onChange={(title) => saver.change({ ...draft, title })}
        onEnter={() => bodyRef.current?.focus()}
      />
      <BodyField
        ref={bodyRef}
        id={`${id}-body`}
        isOnPaper
        value={draft.bodyMd}
        onChange={(bodyMd) => saver.change({ ...draft, bodyMd })}
      />
    </DocumentPage>
  );
}
