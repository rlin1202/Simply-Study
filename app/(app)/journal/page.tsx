import { BookOpenIcon } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";

export const metadata: Metadata = { title: "Journal" };

export default function JournalPage() {
  return (
    <AppPage title="Journal">
      <EmptyState
        icon={BookOpenIcon}
        heading="No entries yet"
        guidance="Your numbered journal entries will be listed here."
      />
    </AppPage>
  );
}
