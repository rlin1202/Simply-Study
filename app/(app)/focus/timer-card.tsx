import { cn } from "cn";
import { BookOpenIcon, CircleAlertIcon, CoffeeIcon, PauseIcon } from "lucide-react";
import { useEffect, useEffectEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { ActiveFocusSession } from "@/db/queries/focus";
import { breakHint, formatTimer, phaseName, tabTitle } from "@/lib/focus/display";
import { alertPhaseEnd } from "@/lib/focus/phase-alert";
import { getPhaseTiming } from "@/lib/focus/timer";
import { isFlowtime } from "@/lib/focus/transitions";

import { EndSessionDialog } from "./end-session-dialog";
import { FinishPhaseButton } from "./finish-phase-button";
import { PauseButton } from "./pause-button";
import { Round } from "./round";
import { useActivity } from "./use-activity";
import type { useFocusSession } from "./use-focus-session";
import { useNow, useWakeUps } from "./use-now";
import { useTabTitle } from "./use-tab-title";

const RETRY_MS = 3_000;

function phaseEnd(session: ActiveFocusSession): number | null {
  const { remainingMs } = getPhaseTiming(session, session.phaseStartedAt ?? new Date());
  if (remainingMs === null || !session.phaseStartedAt) return null;
  return session.phaseStartedAt.getTime() + remainingMs;
}

/**
 * The countdown and its buttons: side by side on a tablet, stacked on a phone and a large screen.
 *
 * Only this card reads the clock, so four ticks a second do not render the note and the lists.
 */
export function TimerCard({
  session,
  taskTitle,
  focus,
  timeZone,
  view,
  timeRef,
  pauseId,
  onEnd,
  children,
}: {
  session: ActiveFocusSession;
  taskTitle: string | null;
  focus: ReturnType<typeof useFocusSession>;
  timeZone: string;
  /** The illustration at the top of the card. */
  view: React.ReactNode;
  timeRef: React.Ref<HTMLDivElement>;
  pauseId: string;
  onEnd: React.ComponentProps<typeof EndSessionDialog>["onEnd"];
  /** What belongs to the timer, such as the task. */
  children: React.ReactNode;
}) {
  const { isReturning, completePhase } = focus;
  const now = useNow();
  const timing = now && getPhaseTiming(session, now);
  const flowtime = isFlowtime(session);
  const activity = useActivity(session, focus.noteActivity);
  const isPaused = session.status === "paused";
  const isBreak = session.currentPhase === "break";
  const PhaseIcon = isBreak ? CoffeeIcon : BookOpenIcon;

  const isCounting = !isPaused && !isReturning;
  useTabTitle(now && !isReturning ? tabTitle(session, now) : null);
  useWakeUps(isCounting ? phaseEnd(session) : null);

  // Nothing moves on while "Resume or end?" is open: the student has not said they are back.
  const shouldComplete = Boolean(timing?.isComplete) && isCounting;
  const tell = useEffectEvent(() => alertPhaseEnd(session, taskTitle, new Date()));
  useEffect(() => {
    if (!shouldComplete) return;
    // Before the server is asked, so it also comes without a connection.
    tell();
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
      <div className="flex w-full items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch lg:flex-col lg:gap-4">
        <div className="flex flex-col gap-1 lg:items-center lg:gap-2">
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <PhaseIcon aria-hidden className="size-4" />
            {phaseName(session)}
          </h2>
          <div
            ref={timeRef}
            role="timer"
            aria-live="off"
            aria-label={flowtime ? "Time so far" : "Time left"}
            className={cn(
              "text-4xl font-extrabold tracking-tight tabular-nums",
              // From an hour on there are two more digits, which the narrow card has no room for.
              timing && timing.elapsedMs >= 3_600_000 && flowtime ? "lg:text-6xl" : "lg:text-7xl",
            )}
          >
            {timing ? formatTimer(timing) : "--:--"}
          </div>
        </div>
        {/* "Pause" gets a row of its own on a large screen. On a phone there is no room for icons. */}
        <div className="flex gap-2 max-sm:*:flex-auto max-sm:*:px-2 max-sm:[&_svg]:hidden lg:w-full lg:flex-wrap lg:*:flex-1 lg:*:px-2 lg:*:first:basis-full">
          <PauseButton id={pauseId} size="lg" session={session} focus={focus} />
          {/* Before "Resume or end?" is answered, nothing else can be done with the phase. */}
          {!isReturning && <FinishPhaseButton session={session} focus={focus} />}
          <EndSessionDialog
            session={session}
            timeZone={timeZone}
            activity={activity}
            isPending={focus.isPending}
            onEnd={onEnd}
          />
        </div>
      </div>
      {activity.problem && (
        <Alert variant="destructive" className="text-left">
          <CircleAlertIcon aria-hidden />
          {activity.problem}
        </Alert>
      )}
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
      {/* As high as the badge also without it, or "Pause" would move everything below. */}
      <div className="flex min-h-5.5 items-center gap-2">
        <p className="text-xs font-medium text-muted-foreground tabular-nums">
          {Math.floor(session.actualWorkSeconds / 60)} min work,{" "}
          {Math.floor(session.actualBreakSeconds / 60)} min break done
        </p>
        {isPaused && (
          <Badge>
            <PauseIcon aria-hidden />
            Paused
          </Badge>
        )}
      </div>
      {flowtime && timing?.phase === "work" && (
        <p className="text-xs font-medium text-muted-foreground">
          A break of about {breakHint(timing.elapsedMs)} min would fit.
        </p>
      )}
      {session.plannedLongBreakMinutes !== null && <Round session={session} />}
      {children}
    </Card>
  );
}
