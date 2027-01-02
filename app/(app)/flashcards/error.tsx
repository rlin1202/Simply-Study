"use client";

import { CircleAlertIcon } from "lucide-react";

import { AppPage } from "@/components/shell/app-page";
import { RetryButton } from "@/components/shell/retry-button";
import { Alert } from "@/components/ui/alert";

/** For the pages of a deck and a quiz. The lists have their own. */
export default function FlashcardsError({ retry }: { error: Error; retry: () => void }) {
  return (
    <AppPage title="Flashcards">
      <div className="flex max-w-lg flex-col items-start gap-3">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          This page couldn&apos;t load. What you saved is still there.
        </Alert>
        <RetryButton variant="outline" retry={retry} />
      </div>
    </AppPage>
  );
}
