import { cn } from "cn";

import { Button } from "@/components/ui/button";
import type { AutosaveState } from "@/lib/autosave/autosaver";

import { SaveStatus } from "./save-status";

/**
 * The row above an open text, with its save status. It stays in view while the text scrolls,
 * because someone who writes at the end of a long text would not see that saving has stopped.
 * globals.css leaves room for it above whatever gets the focus.
 */
export function StatusBar({
  state: { status, hasBackup },
  problemRef,
  before,
  after,
  isBoxed = false,
}: {
  state: Pick<AutosaveState<unknown>, "status" | "hasBackup">;
  /** The explanation from SaveProblem, which can be far above what is on screen. */
  problemRef: React.RefObject<HTMLDivElement | null>;
  before?: React.ReactNode;
  after?: React.ReactNode;
  /** For the panel on the Focus page. On a large screen it scrolls by itself, padding included. */
  isBoxed?: boolean;
}) {
  const hasProblem = status !== "saved" && status !== "saving";
  return (
    <div
      data-status-bar
      // It touches what stays above it, so it leaves out the gap of 1rem in --sticky-top.
      className={cn(
        "sticky top-[calc(var(--sticky-top)-1rem)] z-10 -mx-2 flex min-h-12 items-center gap-2 bg-card px-2",
        isBoxed ? "lg:-top-4" : "lg:top-0",
      )}
    >
      {before}
      <div className="min-w-0 flex-1">
        <SaveStatus status={status} hasBackup={hasBackup} />
      </div>
      {hasProblem && (
        <Button variant="outline" onClick={() => problemRef.current?.focus()}>
          Details
        </Button>
      )}
      {after}
    </div>
  );
}
