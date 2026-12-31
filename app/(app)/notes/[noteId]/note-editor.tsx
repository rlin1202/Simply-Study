"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";

import { DeleteButton } from "@/components/editor/delete-button";
import { DocumentPage, PAPER_TEXT } from "@/components/editor/document-page";
import { SaveProblem } from "@/components/editor/save-problem";
import { SaveState } from "@/components/editor/status-bar";
import { TitleField } from "@/components/editor/title-field";
import { noteToText, useNoteDraft } from "@/components/editor/use-note-draft";
import { TextArea } from "@/components/rich-text/text-area";
import { TextToolbar } from "@/components/rich-text/text-toolbar";
import { type TextHandle, useTextEditor } from "@/components/rich-text/use-text-editor";
import type { OpenNote } from "@/db/queries/notes";

import { deleteNoteAction } from "../actions";
import { NOTES } from "./section";

export function NoteEditor({ note }: { note: OpenNote }) {
  const router = useRouter();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<TextHandle>(null);
  const problemRef = useRef<HTMLDivElement>(null);
  const { saver, ...state } = useNoteDraft(note, titleRef);
  const { draft } = state;
  const text = useTextEditor({
    ref: bodyRef,
    value: draft.bodyMd,
    onChange: (bodyMd) => saver.change({ ...saver.getState().draft, bodyMd }),
    placeholder: "Start writing",
    attributes: PAPER_TEXT,
  });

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
            <DeleteButton
              noun="note"
              onDelete={async () => {
                await saver.delete(() => deleteNoteAction(note.id));
                router.replace(NOTES.href);
                router.refresh();
              }}
            />
          </div>
        </>
      }
      toolbar={<TextToolbar editor={text} />}
      notice={
        <SaveProblem
          ref={problemRef}
          state={state}
          saver={saver}
          noun="note"
          kind="notes"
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
      <TextArea editor={text} value={draft.bodyMd} className="leading-7" />
    </DocumentPage>
  );
}
