import { CalendarDaysIcon } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <AppPage title="Calendar">
      <EmptyState
        icon={CalendarDaysIcon}
        heading="Nothing scheduled yet"
        guidance="Tasks with a due date and imported events will show up here."
      />
    </AppPage>
  );
}
