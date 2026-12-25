"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect } from "react";

import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Shown when any signed-in page fails to load. The navigation around it keeps working. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);

  return (
    <AppPage title="Something went wrong">
      <div className="flex max-w-lg flex-col items-start gap-3">
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          This page couldn&apos;t load. Your saved work is not affected.
        </Alert>
        <Button onClick={() => retry()}>Try again</Button>
      </div>
    </AppPage>
  );
}
