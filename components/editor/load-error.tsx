"use client";

import { TriangleAlertIcon } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Shown when something could not be loaded. `retry` asks the server again. */
export function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>Couldn&apos;t load {what}.</p>
        <Button variant="outline" className="text-foreground" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </Alert>
  );
}

/**
 * Catches errors of the list. A route's error.tsx does not cover its own layout, which is where
 * the list is.
 */
export const ListErrorBoundary = catchError(({ what }: { what: string }, { retry }: ErrorInfo) => (
  <LoadError what={what} retry={retry} />
));
