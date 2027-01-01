import { cn } from "cn";
import { BookOpenIcon, CoffeeIcon } from "lucide-react";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { formatTimer } from "@/lib/focus/display";
import { getPhaseTiming } from "@/lib/focus/timer";

import { useNow } from "./use-now";

/**
 * The time in the top bar while the timer is out of view. Screen readers still have the timer, so
 * this copy is only for the eyes. It reads the clock by itself, like the timer.
 */
export function BarTime({ session }: { session: ActiveFocusSession }) {
  const now = useNow();
  const timing = now && getPhaseTiming(session, now);
  // From an hour on there are two more digits, which a small phone has no room for.
  const isLong = timing?.remainingMs === null && timing.elapsedMs >= 3_600_000;
  const PhaseIcon = session.currentPhase === "break" ? CoffeeIcon : BookOpenIcon;
  return (
    <span
      aria-hidden
      className={cn(
        "mr-auto flex items-center gap-2 text-2xl font-extrabold tracking-tight tabular-nums",
        isLong && "max-sm:text-lg max-sm:[&_svg]:hidden",
      )}
    >
      <PhaseIcon className="size-4" />
      {timing ? formatTimer(timing) : "--:--"}
    </span>
  );
}
