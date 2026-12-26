"use client";

import { CircleAlertIcon } from "lucide-react";

import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function FocusError({ retry }: { error: Error; retry: () => void }) {
  return (
    <AppPage title="Focus">
      <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3">
        <Alert variant="destructive" className="w-full">
          <CircleAlertIcon aria-hidden />
          The Focus page couldn&apos;t load. A running session keeps its time.
        </Alert>
        <Button variant="outline" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </AppPage>
  );
}
