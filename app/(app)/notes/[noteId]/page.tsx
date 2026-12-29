import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { getNote } from "@/db/queries/notes";
import { requireUserId } from "@/lib/auth/session";
import { noteIdSchema } from "@/lib/notes/draft";

import { NoteEditor } from "./note-editor";

/** `cache` makes the page and its title share one query. It compares ids, not `params`. */
const loadNote = cache(async (id: string) => {
  const userId = await requireUserId();
  // Postgres fails on a uuid it cannot parse, so check before asking.
  const noteId = noteIdSchema.safeParse(id);
  return noteId.success ? getNote(userId, noteId.data) : null;
});

export async function generateMetadata({ params }: PageProps<"/notes/[noteId]">): Promise<Metadata> {
  const note = await loadNote((await params).noteId);
  return { title: note ? note.draft.title || "Untitled note" : "Note not found" };
}

/** loading.tsx is the Suspense boundary around this page. */
export default async function NotePage({ params }: PageProps<"/notes/[noteId]">) {
  const note = await loadNote((await params).noteId);
  if (!note) notFound();

  return <NoteEditor key={note.id} note={note} />;
}
