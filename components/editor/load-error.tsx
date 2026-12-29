"use client";

import { TriangleAlertIcon } from "lucide-react";
import { catchError, type ErrorInfo } from "next/error";

import { RetryButton } from "@/components/shell/retry-button";
import { Alert } from "@/components/ui/alert";

/** Shown when something could not be loaded. `retry` asks the server again. */
export function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <div className="flex flex-col items-start gap-2">
        <p>Couldn&apos;t load {what}.</p>
        <RetryButton variant="outline" className="text-foreground" retry={retry} />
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
