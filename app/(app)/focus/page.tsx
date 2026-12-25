import { TimerIcon } from "lucide-react";
import type { Metadata } from "next";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";

export const metadata: Metadata = { title: "Focus" };

export default function FocusPage() {
  return (
    <AppPage title="Focus">
      <EmptyState
        icon={TimerIcon}
        heading="No session running"
        guidance="You will be able to start a timed study session here."
      />
    </AppPage>
  );
}
