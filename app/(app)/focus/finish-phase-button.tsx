import { BookOpenIcon, SkipForwardIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ActiveFocusSession } from "@/db/queries/focus";

import type { useFocusSession } from "./use-focus-session";

/** Moves on to the break, or back to work, before the time is up. What was done until then counts. */
export function FinishPhaseButton({
  session,
  focus,
}: {
  session: ActiveFocusSession;
  focus: ReturnType<typeof useFocusSession>;
}) {
  const isBreak = session.currentPhase === "break";
  return (
    <Button
      variant="outline"
      size="lg"
      className="px-4"
      // Not disabled while saving: that would drop keyboard focus from the button.
      aria-busy={focus.isPending}
      onClick={(event) => {
        // The second half of a double-click would finish the next phase as well.
        if (focus.isPending || event.detail > 1) return;
        focus.finishPhase(session);
      }}
    >
      {isBreak ? <BookOpenIcon aria-hidden /> : <SkipForwardIcon aria-hidden />}
      {isBreak ? "Back to work" : "Finish early"}
    </Button>
  );
}
