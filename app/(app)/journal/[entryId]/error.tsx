"use client";

import { LoadError } from "@/components/editor/load-error";
import { AppPage } from "@/components/shell/app-page";

export default function JournalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <AppPage title="Journal">
      <LoadError what="this entry" retry={retry} />
    </AppPage>
  );
}
