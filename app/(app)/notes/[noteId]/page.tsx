import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getNote } from "@/db/queries/notes";
import { requireUserId } from "@/lib/auth/session";
import { noteIdSchema } from "@/lib/notes/draft";

import { NoteEditor } from "./note-editor";

export const metadata: Metadata = { title: "Edit note" };

/** loading.tsx is the Suspense boundary around this page. */
export default async function NotePage({ params }: PageProps<"/notes/[noteId]">) {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const noteId = noteIdSchema.safeParse((await params).noteId);
  const note = noteId.success ? await getNote(userId, noteId.data) : null;
  if (!note) notFound();

  return <NoteEditor key={note.id} note={note} />;
}
