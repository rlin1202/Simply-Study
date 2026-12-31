import type { Metadata } from "next";
import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { DocumentCard, DocumentGrid } from "@/components/editor/document-card";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { ListSkeleton } from "@/components/editor/skeletons";
import { UnsavedDrafts } from "@/components/editor/unsaved-drafts";
import { EmptyState } from "@/components/empty-state";
import { NotesArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { KeepPlace } from "@/components/shell/keep-place";
import { listBlankNotes, listNotes } from "@/db/queries/notes";
import { isNearlyFull } from "@/db/queries/storage";
import { requireProfile } from "@/lib/auth/session";

import { createNoteAction } from "./actions";

export const metadata: Metadata = { title: "Notes" };

/** Every note as a card. An open note is a page of its own. */
export default function NotesPage() {
  return (
    <AppPage title="Notes" action={<CreateButton action={createNoteAction} label="New note" />}>
      <ListErrorBoundary what="your notes">
        <Suspense fallback={<ListSkeleton />}>
          <NoteList />
        </Suspense>
      </ListErrorBoundary>
    </AppPage>
  );
}

async function NoteList() {
  const { userId, timezone } = await requireProfile();
  const [blank, isAccountNearlyFull] = await Promise.all([listBlankNotes(userId), isNearlyFull(userId, "notes")]);
  // Blank ones take room too, and only what is listed can be deleted.
  const notes = await listNotes(userId, undefined, isAccountNearlyFull);
  const unsaved = <UnsavedDrafts blank={blank} kind="note" owner={userId} />;
  if (notes.length === 0) {
    return (
      <>
        {unsaved}
        <EmptyState
          icon={NotesArt}
          heading="No notes yet"
          guidance="Write down what you want to remember. It saves while you type."
          action={<CreateButton action={createNoteAction} label="New note" />}
        />
      </>
    );
  }

  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timezone });
  return (
    <section aria-labelledby="note-list-heading">
      <h2 id="note-list-heading" className="sr-only">
        All notes
      </h2>
      <KeepPlace />
      {unsaved}
      <DocumentGrid>
        {notes.map((note) => (
          <DocumentCard
            key={note.id}
            href={`/notes/${note.id}`}
            title={note.title || "Untitled note"}
            excerpt={note.excerpt}
          >
            <p className="text-xs font-medium text-muted-foreground tabular-nums">
              <time dateTime={note.lastEditedAt.toISOString()}>{day.format(note.lastEditedAt)}</time>
            </p>
          </DocumentCard>
        ))}
      </DocumentGrid>
    </section>
  );
}
