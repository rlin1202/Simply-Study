"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect } from "react";

import { AppPage } from "@/components/shell/app-page";
import { RetryButton } from "@/components/shell/retry-button";
import { Alert } from "@/components/ui/alert";
import { rememberSession } from "@/lib/focus/session-hint";

export default function FocusError({ retry }: { error: Error; retry: () => void }) {
  // The navigation is hidden while a session is expected, and here it is needed.
  useEffect(() => rememberSession(false), []);
  return (
    <AppPage title="Focus">
      <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3">
        <Alert variant="destructive" className="w-full">
          <CircleAlertIcon aria-hidden />
          The Focus page couldn&apos;t load. A running session keeps its time.
        </Alert>
        <RetryButton variant="outline" retry={retry} />
      </div>
    </AppPage>
  );
}
