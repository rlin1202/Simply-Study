import { SquareKanbanIcon } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";

export const metadata: Metadata = { title: "Tasks" };

export default function TasksPage() {
  return (
    <AppPage title="Tasks">
      <EmptyState
        icon={SquareKanbanIcon}
        heading="No tasks yet"
        guidance="Your board will show what is to do, in progress and complete."
      />
    </AppPage>
  );
}
