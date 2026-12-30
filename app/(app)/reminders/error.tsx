"use client";

import { CircleAlertIcon } from "lucide-react";

import { AppPage } from "@/components/shell/app-page";
import { RetryButton } from "@/components/shell/retry-button";
import { Alert } from "@/components/ui/alert";

export default function RemindersError({ retry }: { error: Error; retry: () => void }) {
  return (
    <AppPage title="Reminders">
      <div className="flex max-w-lg flex-col items-start gap-3">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          Your reminders couldn&apos;t load. They are still saved.
        </Alert>
        <RetryButton variant="outline" retry={retry} />
      </div>
    </AppPage>
  );
}
