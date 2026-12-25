import { BookOpenIcon, CoffeeIcon, PauseIcon, PlayIcon } from "lucide-react";
import { useEffect, useId } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ActiveFocusSession, FocusTaskOption } from "@/db/queries/focus";
import { formatRemaining } from "@/lib/focus/display";
import { getPhaseTiming } from "@/lib/focus/timer";

import { EndSessionDialog } from "./end-session-dialog";
import { Scratchpad } from "./scratchpad";
import { TaskSelect } from "./task-select";
import type { useFocusSession } from "./use-focus-session";
import { useNow } from "./use-now";
import { useScratchpad } from "./use-scratchpad";

const RETRY_MS = 3_000;

export function SessionPanel({
  session,
  focus,
  taskOptions,
}: {
  session: ActiveFocusSession;
  focus: ReturnType<typeof useFocusSession>;
  taskOptions: FocusTaskOption[];
}) {
  const { isReturning, isPending, completePhase } = focus;
  const id = useId();
  const now = useNow();
  const scratchpad = useScratchpad(session.id, session.scratchpadMd);

  const timing = now && getPhaseTiming(session, now);
  const isPaused = session.status === "paused";
  const isBreak = session.currentPhase === "break";
  const isOver = timing?.isComplete ?? false;

  // Nothing moves on while "Resume or end?" is open: the student has not said they are back.
  const shouldComplete = isOver && !isPaused && !isReturning;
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

  const showResume = isPaused || isReturning;
  const PhaseIcon = isBreak ? CoffeeIcon : BookOpenIcon;

  return (
    <>
      <TaskSelect
        id={`${id}-task`}
        taskId={session.taskId}
        options={taskOptions}
        onChange={(taskId) => focus.linkTask(session, taskId)}
      />
      <Card className="items-center gap-6 py-8 text-center">
        <div className="flex flex-col items-center gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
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
          className="font-mono text-5xl font-semibold tracking-tight tabular-nums"
        >
          {timing ? formatRemaining(timing.remainingMs ?? 0) : "--:--"}
        </div>
        {isReturning && (
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold">Resume or end?</p>
            <p className="text-sm text-muted-foreground">
              {isOver
                ? `Your ${isBreak ? "break" : "work phase"} finished while you were away.`
                : "This session is still open."}
            </p>
          </div>
        )}
        <div className="flex w-full flex-col justify-center gap-2 sm:w-auto sm:flex-row">
          <Button
            size="lg"
            // Not disabled while saving: that would drop keyboard focus from the button.
            aria-busy={isPending}
            onClick={() => {
              if (isPending) return;
              if (showResume) focus.resume(session);
              else focus.pause(session.id);
            }}
          >
            {showResume ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
            {showResume ? "Resume" : "Pause"}
          </Button>
          <EndSessionDialog
            isPending={isPending}
            onEnd={(notes) => focus.end(session.id, { ...notes, scratchpad: scratchpad.text })}
          />
        </div>
        <p className="text-xs font-medium text-muted-foreground tabular-nums">
          Completed: {Math.floor(session.actualWorkSeconds / 60)} min work,{" "}
          {Math.floor(session.actualBreakSeconds / 60)} min break
        </p>
      </Card>
      <Scratchpad {...scratchpad} />
    </>
  );
}
