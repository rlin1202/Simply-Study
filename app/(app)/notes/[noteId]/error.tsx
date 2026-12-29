"use client";

import { LoadError } from "@/components/editor/load-error";
import { AppPage } from "@/components/shell/app-page";

export default function NotesError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <AppPage title="Notes">
      <LoadError what="this note" retry={retry} />
    </AppPage>
  );
}
