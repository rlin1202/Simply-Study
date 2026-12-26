import { Suspense } from "react";

import { CreateButton } from "@/components/editor/create-button";
import { ListDetail } from "@/components/editor/list-detail";
import { ListLink } from "@/components/editor/list-link";
import { ListErrorBoundary } from "@/components/editor/load-error";
import { ListSkeleton } from "@/components/editor/skeletons";
import { EmptyState } from "@/components/empty-state";
import { NotesArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { listNotes } from "@/db/queries/notes";
import { requireProfile } from "@/lib/auth/session";

import { createNoteAction } from "./actions";

/** The list is in the layout, so opening another note loads only that note. */
export default function NotesLayout({ children }: LayoutProps<"/notes">) {
  return (
    <AppPage title="Notes" action={<CreateButton action={createNoteAction} label="New note" />}>
      <ListDetail
        list={
          <ListErrorBoundary what="your notes">
            <Suspense fallback={<ListSkeleton />}>
              <NoteList />
            </Suspense>
          </ListErrorBoundary>
        }
      >
        {children}
      </ListDetail>
    </AppPage>
  );
}

async function NoteList() {
  const { userId, timezone } = await requireProfile();
  const notes = await listNotes(userId);
  if (notes.length === 0) {
    return (
      <EmptyState
        icon={NotesArt}
        heading="No notes yet"
        guidance="Write down what you want to remember. It saves while you type."
        action={<CreateButton action={createNoteAction} label="New note" />}
      />
    );
  }

  const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timezone });
  return (
    <section aria-labelledby="note-list-heading">
      <h2 id="note-list-heading" className="sr-only">
        All notes
      </h2>
      <ul className="flex flex-col gap-1">
        {notes.map((note) => (
          <li key={note.id}>
            <ListLink id={note.id} href={`/notes/${note.id}`}>
              <h3 className="truncate text-base font-bold">{note.title || "Untitled note"}</h3>
              {note.excerpt && (
                <p className="truncate text-sm text-muted-foreground">{note.excerpt}</p>
              )}
              <p className="text-xs font-medium text-muted-foreground tabular-nums">
                <time dateTime={note.lastEditedAt.toISOString()}>
                  {day.format(note.lastEditedAt)}
                </time>
              </p>
            </ListLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
