import { NotebookTextIcon } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";

export const metadata: Metadata = { title: "Notes" };

export default function NotesPage() {
  return (
    <AppPage title="Notes">
      <EmptyState
        icon={NotebookTextIcon}
        heading="No notes yet"
        guidance="Notes you write will be listed here."
      />
    </AppPage>
  );
}
