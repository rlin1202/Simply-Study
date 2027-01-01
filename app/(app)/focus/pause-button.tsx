import { PauseIcon, PlayIcon } from "lucide-react";
import { useLayoutEffect } from "react";

import { Button } from "@/components/ui/button";
import type { ActiveFocusSession } from "@/db/queries/focus";

import { ignoreHeldKey } from "./held-key";
import type { useFocusSession } from "./use-focus-session";

type PauseButtonProps = {
  id: string;
  session: ActiveFocusSession;
  focus: ReturnType<typeof useFocusSession>;
  size?: "lg";
};

export function PauseButton({ session, focus, ...props }: PauseButtonProps) {
  const { isPending, isReturning } = focus;
  const showResume = session.status === "paused" || isReturning;
  return (
    <Button
      // Not disabled while saving: that would drop keyboard focus from the button.
      aria-busy={isPending}
      onKeyDown={ignoreHeldKey}
      onClick={() => {
        if (isPending) return;
        if (showResume) focus.resume(session);
        else focus.pause(session.id);
      }}
      className="px-4"
      {...props}
    >
      {showResume ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
      {showResume ? "Resume" : "Pause"}
    </Button>
  );
}

/** The one in the top bar, while the timer is out of view. */
export function BarPauseButton({ pauseId, ...props }: PauseButtonProps & { pauseId: string }) {
  const { id } = props;
  // It goes away on the way back up. If it has the keyboard focus, the one on the timer gets it.
  useLayoutEffect(
    () => () => {
      if (document.activeElement?.id !== id) return;
      document.getElementById(pauseId)?.focus({ preventScroll: true });
    },
    [id, pauseId],
  );
  return <PauseButton {...props} />;
}
