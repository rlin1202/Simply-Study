import { cn } from "cn";
import { ArrowLeftIcon, CalendarDaysIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { StudyView } from "@/components/illustrations/study-view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { barButtons, focusRing } from "@/components/ui/styles";
import type { ActiveFocusSession, FocusTaskOption } from "@/db/queries/focus";
import type { EndSessionInput } from "@/lib/focus/input";
import type { FocusNoteOption } from "@/lib/focus/note-options";
import { rememberOpenNote, useIsOpenNoteNew, useOpenNoteId } from "@/lib/focus/open-note";
import type { WeekGroup } from "@/lib/focus/week";
import type { PartOfDay } from "@/lib/home/greeting";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { useHeightVariable } from "@/lib/hooks/use-height-variable";
import { useIsAboveView } from "@/lib/hooks/use-is-above-view";

import { LinkSelect } from "./link-select";
import { NotePanel } from "./note-panel";
import { BarPauseButton } from "./pause-button";
import { Scratchpad } from "./scratchpad";
import { BarTime } from "./bar-time";
import { TimerCard } from "./timer-card";
import type { useFocusSession } from "./use-focus-session";
import { useScratchpad } from "./use-scratchpad";
import { WeekTasks } from "./week-tasks";

const BAR_HEIGHT = 48;

/** Below 1024px there is room for one of these under the timer. */
type View = "note" | "scratchpad" | "week";
const VIEW_LABELS: Record<View, string> = {
  note: "Note",
  scratchpad: "Scratchpad",
  week: "This week",
};

/**
 * Focus mode: the timer, one task, one note and the scratchpad, without the app's navigation.
 * The week's tasks stay behind a button while the student works, and come back for the break.
 */
export function SessionPanel({
  session,
  focus,
  alert,
  taskOptions,
  noteOptions,
  time,
  week,
}: {
  session: ActiveFocusSession;
  focus: ReturnType<typeof useFocusSession>;
  /** A problem to show above everything else. */
  alert: React.ReactNode;
  taskOptions: FocusTaskOption[];
  noteOptions: FocusNoteOption[];
  /** Which sky the view above the timer shows. */
  time: PartOfDay;
  week: WeekGroup[];
}) {
  const id = useId();
  const router = useRouter();
  // Once the timer has scrolled away, the top bar shows the time and "Pause", so the note gets the
  // whole window and the time never disappears.
  const [timerRef, isTimerAway] = useIsAboveView<HTMLDivElement>();
  const barAlertRef = useHeightVariable("--bar-alert");
  const scratchpad = useScratchpad(session.id, session.scratchpadMd);
  const noteId = useOpenNoteId(session.id);
  const isNoteNew = useIsOpenNoteNew(session.id);
  const [chosenView, setChosenView] = useState<View | null>(null);
  const [isWeekOpen, setIsWeekOpen] = useState(false);

  const isBreak = session.currentPhase === "break";
  // Opening the week lasts for one phase, so every work phase starts without it.
  const [shownPhase, setShownPhase] = useState(session.currentPhase);
  if (shownPhase !== session.currentPhase) {
    setShownPhase(session.currentPhase);
    setIsWeekOpen(false);
    // Forgotten, or the next break would switch to the week while the student is writing.
    if (chosenView === "week" && !isBreak) setChosenView(null);
  }

  // The week and its button take turns, and either can have the keyboard focus at that moment.
  const showWeek = isBreak || isWeekOpen;
  useFocusFallback(showWeek ? 1 : 0, `${id}-week-button`, `${id}-week`, `${id}-leave`);
  // The list came with the page, which can be hours old by the time the student looks at it.
  useEffect(() => {
    if (showWeek) router.refresh();
  }, [showWeek, router]);

  const defaultView = noteId ? "note" : "scratchpad";
  const view = chosenView === "week" && !showWeek ? defaultView : (chosenView ?? defaultView);
  const views: View[] = showWeek ? ["note", "scratchpad", "week"] : ["note", "scratchpad"];
  // On a small screen only the chosen panel shows. On a large one they all do.
  const inView = (panel: View) => (view === panel ? "" : "max-lg:hidden");

  // On a phone on its side the week opens below the window, as if nothing had happened.
  const weekCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isWeekOpen || !weekCard.current) return;
    const { top } = weekCard.current.getBoundingClientRect();
    if (top < BAR_HEIGHT || top > window.innerHeight - 2 * BAR_HEIGHT) {
      weekCard.current.scrollIntoView({ block: "start" });
    }
  }, [isWeekOpen]);

  function toggleWeek() {
    setIsWeekOpen(!isWeekOpen);
    setChosenView(isWeekOpen ? null : "week");
  }
  async function end(notes: Omit<EndSessionInput, "scratchpad">) {
    if (scratchpad.state === "too-long") return "The scratchpad is too long to save. Shorten it first.";
    const problem = await focus.end(session.id, { ...notes, scratchpad: scratchpad.text });
    if (!problem) scratchpad.forget();
    return problem;
  }
  const barLabel = isTimerAway ? "max-sm:sr-only" : "";

  return (
    <div data-focus-session className="flex flex-1 flex-col bg-muted pt-12">
      {/* Fixed, not sticky: the browser scrolls the page for a sticky button that gets the focus. */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-border bg-background pr-4 pl-2 lg:pl-4">
        <h1 className="sr-only">Focus</h1>
        <Button variant="ghost" asChild className="px-2">
          <Link id={`${id}-leave`} href="/">
            <ArrowLeftIcon aria-hidden />
            <span className={barLabel}>Leave focus</span>
          </Link>
        </Button>
        {isTimerAway && <BarTime session={session} />}
        <div className={cn(barButtons, "flex gap-3")}>
          {isTimerAway && (
            <BarPauseButton
              id={`${id}-bar-pause`}
              pauseId={`${id}-pause`}
              session={session}
              focus={focus}
            />
          )}
          {!isBreak && (
            <Button
              id={`${id}-week-button`}
              variant="outline"
              aria-expanded={isWeekOpen}
              onClick={toggleWeek}
              className={isTimerAway ? "max-sm:px-3" : ""}
            >
              <CalendarDaysIcon aria-hidden />
              <span className={barLabel}>This week</span>
            </Button>
          )}
        </div>
      </header>
      <div
        className={cn(
          "flex w-full flex-1 flex-col gap-4 p-4 lg:grid lg:flex-none lg:justify-center lg:gap-6 lg:p-6",
          // With a note, its panel scrolls. Without one the page does, or a low window would leave
          // the scratchpad only a line or two.
          noteId
            ? "lg:h-[calc(100dvh-3rem)] lg:min-h-[40rem] lg:grid-rows-[auto_minmax(0,1fr)]"
            : "lg:min-h-[calc(100dvh-3rem)] lg:grid-rows-[auto_auto_minmax(15rem,1fr)]",
          noteId &&
            (showWeek
              ? "lg:grid-cols-[20rem_minmax(0,48rem)_15rem]"
              : "lg:grid-cols-[20rem_minmax(0,48rem)]"),
          !noteId &&
            (showWeek
              ? "lg:grid-cols-[minmax(0,40rem)_15rem]"
              : "lg:grid-cols-[minmax(0,40rem)]"),
        )}
      >
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1">
          {alert && (
            // One element for both places, or a screen reader would read the problem again on scrolling.
            <div
              ref={isTimerAway ? barAlertRef : undefined}
              className={
                isTimerAway ? "fixed inset-x-0 top-12 z-20 border-b border-border bg-background p-2" : ""
              }
            >
              {alert}
            </div>
          )}
          <TimerCard
            timeRef={timerRef}
            pauseId={`${id}-pause`}
            session={session}
            taskTitle={taskOptions.find(({ id }) => id === session.taskId)?.title ?? null}
            focus={focus}
            view={
              <StudyView
                time={time}
                // Only where the window is tall enough to leave room for the scratchpad below. The
                // card is twice as wide without a note, and a lower view would cut off the sun.
                className={cn(
                  "hidden w-full",
                  noteId
                    ? "h-28 [@media(min-width:1024px)_and_(min-height:820px)]:block"
                    : "h-40 [@media(min-width:1024px)_and_(min-height:980px)]:block",
                )}
              />
            }
            onEnd={end}
          >
            <LinkSelect
              id={`${id}-task`}
              label="Task"
              none="No task"
              value={session.taskId}
              options={taskOptions}
              onChange={(taskId) => focus.linkTask(session, taskId)}
              className="w-full border-t border-border pt-3 max-lg:flex-row max-lg:items-center max-lg:gap-3 lg:pt-4"
            />
          </TimerCard>
        </div>

        <div
          role="group"
          aria-label="Show below the timer"
          className="flex gap-1 rounded-lg border border-border bg-card p-1 lg:hidden"
        >
          {views.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setChosenView(option)}
              className={cn(
                focusRing,
                "min-h-11 flex-1 rounded-md px-2 text-sm text-muted-foreground aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-accent-foreground",
              )}
            >
              {VIEW_LABELS[option]}
            </button>
          ))}
        </div>

        <NotePanel
          noteId={noteId}
          isNew={isNoteNew}
          options={noteOptions}
          onChange={(next, isNew) => {
            rememberOpenNote(session.id, next, isNew);
            setChosenView("note");
          }}
          className={cn(
            inView("note"),
            "max-lg:flex-1",
            noteId
              ? "lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:scroll-pt-36 lg:overflow-y-auto"
              : "lg:col-start-1 lg:row-start-2",
          )}
        />
        <Scratchpad
          text={scratchpad.text}
          setText={scratchpad.setText}
          state={scratchpad.state}
          isRestored={scratchpad.isRestored}
          className={cn(
            inView("scratchpad"),
            "max-lg:flex-1 lg:col-start-1 lg:overflow-y-auto",
            noteId ? "lg:row-start-2" : "lg:row-start-3",
          )}
        />
        {showWeek && (
          <Card
            ref={weekCard}
            role="region"
            aria-labelledby={`${id}-week`}
            className={cn(
              inView("week"),
              "scroll-mt-16 max-lg:flex-1 lg:row-start-1 lg:overflow-y-auto",
              noteId
                ? "lg:col-start-3 lg:row-span-2"
                : "lg:col-start-2 lg:row-span-3 lg:max-h-[calc(100dvh-6rem)]",
            )}
          >
            <h2 id={`${id}-week`} tabIndex={-1} className="text-lg font-extrabold">
              This week
            </h2>
            <WeekTasks
              week={week}
              taskId={session.taskId}
              chosenLabel="Working on this"
              onChoose={(taskId) => focus.linkTask(session, taskId)}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
