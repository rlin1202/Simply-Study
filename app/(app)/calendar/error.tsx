"use client";

import { CircleAlertIcon } from "lucide-react";

import { AppPage } from "@/components/shell/app-page";
import { RetryButton } from "@/components/shell/retry-button";
import { Alert } from "@/components/ui/alert";

export default function CalendarError({ retry }: { error: Error; retry: () => void }) {
  return (
    <AppPage title="Calendar">
      <div className="flex max-w-lg flex-col items-start gap-3">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          Your calendar couldn&apos;t load. Your events are still saved.
        </Alert>
        <RetryButton variant="outline" retry={retry} />
      </div>
    </AppPage>
  );
}
