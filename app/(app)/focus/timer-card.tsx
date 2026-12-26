import { BookOpenIcon, CoffeeIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useEffect } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ActiveFocusSession } from "@/db/queries/focus";
import { formatRemaining } from "@/lib/focus/display";
import { getPhaseTiming } from "@/lib/focus/timer";

import { EndSessionDialog } from "./end-session-dialog";
import type { useFocusSession } from "./use-focus-session";
import { useNow } from "./use-now";

const RETRY_MS = 3_000;

/**
 * The countdown and its buttons: side by side on a small screen, stacked on a large one.
 *
 * Only this card reads the clock, so four ticks a second do not render the note and the lists.
 */
export function TimerCard({
  session,
  focus,
  view,
  onEnd,
  children,
}: {
  session: ActiveFocusSession;
  focus: ReturnType<typeof useFocusSession>;
  /** The illustration at the top of the card. */
  view: React.ReactNode;
  onEnd: React.ComponentProps<typeof EndSessionDialog>["onEnd"];
  /** What belongs to the timer, such as the task. */
  children: React.ReactNode;
}) {
  const { isReturning, isPending, completePhase } = focus;
  const now = useNow();
  const timing = now && getPhaseTiming(session, now);
  const isPaused = session.status === "paused";
  const isBreak = session.currentPhase === "break";
  const showResume = isPaused || isReturning;
  const PhaseIcon = isBreak ? CoffeeIcon : BookOpenIcon;

  // Nothing moves on while "Resume or end?" is open: the student has not said they are back.
  const shouldComplete = Boolean(timing?.isComplete) && !isPaused && !isReturning;
  useEffect(() => {
    if (!shouldComplete) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let isCancelled = false;
    const attempt = async () => {
      const isDone = await completePhase(session);
      if (!isDone && !isCancelled) retry = setTimeout(attempt, RETRY_MS);
    };
    attempt();
    return () => {
      isCancelled = true;
      clearTimeout(retry);
    };
  }, [shouldComplete, completePhase, session]);

  return (
    <Card className="max-lg:gap-3 max-lg:p-3 lg:items-center lg:text-center">
      <div className="-mx-4 -mt-4 self-stretch overflow-hidden rounded-t-md empty:hidden max-lg:hidden">
        {view}
      </div>
      <div className="flex w-full items-center justify-between gap-3 lg:flex-col lg:gap-4">
        <div className="flex flex-col gap-1 lg:items-center lg:gap-2">
          <div className="flex flex-wrap items-center gap-2 lg:justify-center">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <PhaseIcon aria-hidden className="size-4" />
              {isBreak ? "Break" : "Work"}
            </h2>
            {isPaused && (
              <Badge>
                <PauseIcon aria-hidden />
                Paused
              </Badge>
            )}
          </div>
          <div
            role="timer"
            aria-live="off"
            aria-label="Time left"
            className="text-4xl font-extrabold tracking-tight tabular-nums lg:text-7xl"
          >
            {timing ? formatRemaining(timing.remainingMs ?? 0) : "--:--"}
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            size="lg"
            // Not disabled while saving: that would drop keyboard focus from the button.
            aria-busy={isPending}
            onClick={() => {
              if (isPending) return;
              if (showResume) focus.resume(session);
              else focus.pause(session.id);
            }}
            className="px-4"
          >
            {showResume ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
            {showResume ? "Resume" : "Pause"}
          </Button>
          <EndSessionDialog isPending={isPending} onEnd={onEnd} />
        </div>
      </div>
      {isReturning && (
        <div className="flex flex-col gap-1">
          <p className="text-base font-bold">Resume or end?</p>
          <p className="text-sm text-muted-foreground">
            {timing?.isComplete
              ? `Your ${isBreak ? "break" : "work phase"} finished while you were away.`
              : "This session is still open."}
          </p>
        </div>
      )}
      <p className="text-xs font-medium text-muted-foreground tabular-nums">
        Completed: {Math.floor(session.actualWorkSeconds / 60)} min work,{" "}
        {Math.floor(session.actualBreakSeconds / 60)} min break
      </p>
      {children}
    </Card>
  );
}
