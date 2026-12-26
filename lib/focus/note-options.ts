import type { NoteListItem } from "@/db/queries/notes";

export type FocusNoteOption = { id: string; title: string };

/** Only what the list needs, so the excerpts are not sent to the browser. */
export const toNoteOptions = (notes: NoteListItem[]): FocusNoteOption[] =>
  notes.map(({ id, title }) => ({ id, title: title || "Untitled note" }));
