import { BookOpenIcon, CoffeeIcon } from "lucide-react";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { formatRemaining } from "@/lib/focus/display";
import { getPhaseTiming } from "@/lib/focus/timer";

import { useNow } from "./use-now";

/**
 * The time in the top bar while the timer is out of view. Screen readers still have the timer, so
 * this copy is only for the eyes. It reads the clock by itself, like the timer.
 */
export function BarTime({ session }: { session: ActiveFocusSession }) {
  const now = useNow();
  const PhaseIcon = session.currentPhase === "break" ? CoffeeIcon : BookOpenIcon;
  return (
    <span
      aria-hidden
      className="mr-auto flex items-center gap-2 text-2xl font-extrabold tracking-tight tabular-nums"
    >
      <PhaseIcon className="size-4" />
      {now ? formatRemaining(getPhaseTiming(session, now).remainingMs ?? 0) : "--:--"}
    </span>
  );
}
