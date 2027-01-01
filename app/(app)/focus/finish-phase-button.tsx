import { BookOpenIcon, CoffeeIcon, SkipForwardIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import type { ActiveFocusSession } from "@/db/queries/focus";
import { isFlowtime } from "@/lib/focus/transitions";

import { ignoreHeldKey } from "./held-key";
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
  const flowtime = isFlowtime(session);
  const lastPress = useRef(-Infinity);
  const Icon = isBreak ? BookOpenIcon : flowtime ? CoffeeIcon : SkipForwardIcon;
  return (
    <Button
      variant="outline"
      size="lg"
      className="px-4"
      // Not disabled while saving: that would drop keyboard focus from the button.
      aria-busy={focus.isPending}
      onKeyDown={ignoreHeldKey}
      onClick={(event) => {
        // The second half of a double-click would finish the next phase as well. With the keyboard
        // `detail` is always 0, so there the time decides.
        const isSecondHalf = event.detail > 1 || (event.detail === 0 && event.timeStamp - lastPress.current < 500);
        if (focus.isPending || isSecondHalf) return;
        lastPress.current = event.timeStamp;
        focus.finishPhase(session);
      }}
    >
      <Icon aria-hidden />
      {isBreak ? "Back to work" : flowtime ? "Take a break" : "Finish early"}
    </Button>
  );
}
