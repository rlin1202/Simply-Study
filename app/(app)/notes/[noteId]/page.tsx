import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { listNoteFolders } from "@/db/queries/note-folders";
import { getNote, getNotePlace, newNote } from "@/db/queries/notes";
import { requireUserId } from "@/lib/auth/session";
import { noteIdSchema } from "@/lib/notes/draft";

import { NoteEditor } from "./note-editor";

type Props = PageProps<"/notes/[noteId]">;

/**
 * `cache` makes the page and its title share one query. It compares ids, not `params`.
 *
 * "New note" leads here with `?new`. Then a note that doesn't exist is one to start, not one that is
 * gone. The address stays like that after the first save, when it makes no difference any more.
 */
const loadNote = cache(async (id: string, isNew: boolean) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const noteId = noteIdSchema.safeParse(id);
  if (!noteId.success) return null;
  return (await getNote(userId, noteId.data)) ?? (isNew ? newNote(userId, noteId.data) : null);
});
const load = async ({ params, searchParams }: Props) =>
  loadNote((await params).noteId, (await searchParams).new !== undefined);

export async function generateMetadata(props: Props): Promise<Metadata> {
  const note = await load(props);
  return { title: note ? note.draft.title || "Untitled note" : "Note not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function NotePage(props: Props) {
  const note = await load(props);
  if (!note) notFound();

  const [place, folders, { folder }] = await Promise.all([
    getNotePlace(note.owner, note.id),
    listNoteFolders(note.owner),
    props.searchParams,
  ]);
  // Where "New note" was pressed, until the first save has put it there.
  const target = folders.find(({ id }) => id === folder)?.id ?? null;
  return (
    <NoteEditor
      key={note.id}
      note={note}
      place={place ?? { folderId: target, isPinned: false, isArchived: false }}
      folders={folders.map(({ id, name }) => ({ id, name }))}
    />
  );
}
