import { Button } from "@/components/ui/button";
import type { AutosaveState } from "@/lib/autosave/autosaver";

import { SaveStatus } from "./save-status";

type SaveStateProps = {
  /** `isDeletedHere` only comes from an open document. */
  state: Pick<AutosaveState<unknown>, "status" | "hasBackup"> & { isDeletedHere?: boolean };
  /** The explanation from SaveProblem, which can be far above what is on screen. */
  problemRef: React.RefObject<HTMLDivElement | null>;
};

/** Whether the text is saved, and a way to the explanation if it isn't. */
export function SaveState({ state: { status, hasBackup, isDeletedHere }, problemRef }: SaveStateProps) {
  if (isDeletedHere) return null;
  const hasProblem = status !== "saved" && status !== "saving";
  return (
    <>
      <SaveStatus status={status} hasBackup={hasBackup} />
      {hasProblem && (
        <Button data-save-details variant="outline" onClick={() => problemRef.current?.focus()}>
          Details
        </Button>
      )}
    </>
  );
}

/**
 * The row above the note on the Focus page. It stays in view while the text scrolls, because
 * someone who writes at the end of a long text would not see that saving has stopped. On a large
 * screen the panel scrolls by itself, padding included. globals.css leaves room for the row above
 * whatever gets the focus. An open document has its own bar (document-page.tsx).
 */
export function StatusBar({
  toolbar,
  ...props
}: SaveStateProps & {
  /** The formatting buttons, which stay in view with the status. */
  toolbar: React.ReactNode;
}) {
  return (
    <div
      data-status-bar
      // It touches what stays above it, so it leaves out the gap of 1rem in --sticky-top.
      className="sticky top-[calc(var(--sticky-top)-1rem)] z-10 -mx-2 flex flex-col bg-card px-2 lg:-top-4 md:pb-1"
    >
      <div className="flex min-h-12 items-center justify-between gap-2">
        <SaveState {...props} />
      </div>
      {toolbar}
    </div>
  );
}
