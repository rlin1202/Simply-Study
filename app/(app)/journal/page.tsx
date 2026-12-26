import type { Metadata } from "next";

export const metadata: Metadata = { title: "Journal" };

/** The right side when no entry is open. Small screens show only the list here. */
export default function JournalPage() {
  return (
    <p className="py-12 text-center text-sm text-muted-foreground">
      Choose an entry from the list, or start a new one.
    </p>
  );
}
