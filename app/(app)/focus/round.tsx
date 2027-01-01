import { cn } from "cn";

import type { ActiveFocusSession } from "@/db/queries/focus";
import { PHASES_PER_ROUND } from "@/lib/focus/limits";
import { phaseOfRound } from "@/lib/focus/timer";

/** How far the next long break is away: a filled dot for each work phase that is done. */
export function Round({ session }: { session: ActiveFocusSession }) {
  const phase = phaseOfRound(session);
  const done = session.currentPhase === "break" ? phase : phase - 1;
  return (
    <div className="flex items-center gap-2">
      <span aria-hidden className="flex gap-1.5">
        {Array.from({ length: PHASES_PER_ROUND }, (_, index) => (
          <span
            key={index}
            className={cn(
              "size-2.5 rounded-full border-2",
              index < phase ? "border-primary" : "border-input",
              index < done && "bg-primary",
            )}
          />
        ))}
      </span>
      <p className="text-xs font-medium text-muted-foreground">
        Phase {phase} of {PHASES_PER_ROUND}
      </p>
    </div>
  );
}
