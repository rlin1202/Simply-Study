import type { NoteView } from "@/db/queries/notes";

/** The link of the view that is open. It gets the focus when a card goes away with its button. */
export const CURRENT_VIEW_ID = "note-view";

export function viewHref(view: NoteView): `/notes${string}` {
  if (view.kind === "folder") return `/notes?folder=${view.folderId}`;
  return view.kind === "archived" ? "/notes?view=archived" : "/notes";
}

/** What the address asks for. A folder that isn't among the student's own counts as `missing`. */
export function readView(
  params: Record<string, string | string[] | undefined>,
  folders: { id: string }[],
): { view: NoteView; isMissing: boolean } {
  const { folder, view } = params;
  if (folders.some(({ id }) => id === folder)) {
    return { view: { kind: "folder", folderId: folder as string }, isMissing: false };
  }
  const isArchived = folder === undefined && view === "archived";
  return { view: { kind: isArchived ? "archived" : "all" }, isMissing: folder !== undefined };
}
