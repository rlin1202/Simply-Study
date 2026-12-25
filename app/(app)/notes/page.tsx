import type { Metadata } from "next";

export const metadata: Metadata = { title: "Notes" };

/** The right side when no note is open. Small screens show only the list here. */
export default function NotesPage() {
  return (
    <p className="py-12 text-center text-sm text-muted-foreground">
      Choose a note from the list, or start a new one.
    </p>
  );
}
