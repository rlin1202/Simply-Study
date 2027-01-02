"use client";

import { cn } from "cn";
import { BookOpenTextIcon, ChevronLeftIcon, ChevronRightIcon, CircleAlertIcon, HistoryIcon, NotebookPenIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { DeleteButton } from "@/components/delete-button";
import { CreateButton } from "@/components/editor/create-button";
import { EmptyState } from "@/components/empty-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { focusRing } from "@/components/ui/styles";
import type { HistorySession } from "@/db/queries/focus-history";
import { actionError } from "@/lib/action-error";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import type { DayRange } from "@/lib/calendar/month";
import {
  barLabel,
  buildHistory,
  sessionCount,
  stepWeek,
  studyTimeText,
  weekOf,
  weekTitle,
  type HistoryDay,
  type TaskTime,
} from "@/lib/focus/history";
import { MAX_WEEK_SESSIONS } from "@/lib/focus/limits";
import { focusFirst } from "@/lib/focus-first";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { formatLongDay } from "@/lib/journal/day";

import { writeAboutSessionAction } from "../../journal/actions";
import { deleteSession } from "../actions";

const SESSIONS_ID = "history-sessions";
/** The height of the longest bar. */
const CHART_REM = 7.5;

/** One week of focus sessions: how long, on which days, for which tasks, and every session. */
export function HistoryScreen({
  sessions: savedSessions,
  hasEarlier,
  isCut,
  week,
  today,
  timeZone,
  isSessionOpen,
}: {
  /** Those that started in the week, the newest first. */
  sessions: HistorySession[];
  /** Whether there are sessions before this week. */
  hasEarlier: boolean;
  /** Whether the week has more sessions than these. */
  isCut: boolean;
  week: DayRange;
  today: string;
  timeZone: string;
  isSessionOpen: boolean;
}) {
  const router = useRouter();
  const headingId = useId();
  const [isLoading, startLoading] = useTransition();
  const [, startDeleting] = useTransition();
  const [sessions, hide] = useOptimistic(savedSessions, (list, id: string) =>
    list.filter((session) => session.id !== id),
  );
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  // The button that was just used goes away with its session.
  useFocusFallback(sessions.length, SESSIONS_ID);

  const isThisWeek = today <= week.to;
  const { seconds, days, tasks } = buildHistory(sessions, week, timeZone);
  const longest = Math.max(...days.map((day) => day.seconds));

  function show(direction: 1 | -1) {
    const next = weekOf(stepWeek(week, direction), today);
    // Without a date, the page moves on to the new week by itself on Monday.
    const address = today <= next.to ? "/focus/history" : (`/focus/history?week=${next.from}` as const);
    startLoading(() => router.push(address, { scroll: false }));
  }

  function remove(session: HistorySession) {
    setProblem(null);
    startDeleting(async () => {
      hide(session.id);
      try {
        await deleteSession(session.id);
        toast.success("Session deleted");
      } catch (reason) {
        const text = actionError(reason, "That didn't reach the server. Check your connection and try again.");
        setProblem({ id: session.id, text });
      }
    });
  }

  // Stays enabled, because disabling the button that was pressed would drop the keyboard focus.
  const stepButton = (label: string, direction: 1 | -1, isPossible: boolean, icon: React.ReactNode) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-disabled={!isPossible}
      className="aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
      onClick={() => isPossible && !isLoading && show(direction)}
    >
      {icon}
    </Button>
  );

  const openNote = isSessionOpen && (
    <p className="text-sm text-muted-foreground">Your open session appears here once you end it.</p>
  );
  if (sessions.length === 0 && !hasEarlier && isThisWeek) {
    return (
      // Takes the focus when the last session is deleted, like the heading of the list below. With a
      // key, because React would turn it into the list, with the focus on it, if that fails.
      <div
        key="empty"
        id={SESSIONS_ID}
        tabIndex={-1}
        role="group"
        aria-label="Sessions"
        className={cn(focusRing, "mx-auto w-full max-w-5xl rounded-md")}
      >
        <EmptyState
          icon={HistoryIcon}
          heading="No sessions yet"
          guidance="Once you end a focus session, you find its time and your notes here."
          action={openNote}
        />
      </div>
    );
  }
  return (
    // Without a set column, the longest title would decide how wide the page is.
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-6 lg:grid-cols-[2fr_3fr]">
      <Card role="region" aria-labelledby={headingId} aria-busy={isLoading}>
        <div className="flex items-center gap-1">
          <h2 id={headingId} aria-live="polite" className="min-w-0 flex-1 text-lg font-extrabold">
            {weekTitle(week, today)}
          </h2>
          {stepButton("Week before", -1, hasEarlier, <ChevronLeftIcon aria-hidden />)}
          {stepButton("Week after", 1, !isThisWeek, <ChevronRightIcon aria-hidden />)}
        </div>
        <p className="text-sm text-muted-foreground">
          <span className="block text-3xl font-extrabold tracking-tight text-foreground tabular-nums">
            {studyTimeText(seconds)}
          </span>
          studied in {sessionCount(sessions.length)}
        </p>
        <WeekChart days={days} longest={longest} today={today} />
        {tasks.length > 0 && <ByTask tasks={tasks} />}
      </Card>
      <Card role="region" aria-labelledby={SESSIONS_ID}>
        <h2 id={SESSIONS_ID} tabIndex={-1} className={cn(focusRing, "self-start rounded-sm text-lg font-extrabold")}>
          Sessions
        </h2>
        {openNote}
        {isCut && (
          <Alert>
            <CircleAlertIcon aria-hidden />
            This week has more than {MAX_WEEK_SESSIONS} sessions. Only the newest {MAX_WEEK_SESSIONS} are shown and
            counted.
          </Alert>
        )}
        {sessions.length === 0 && <p className="text-sm text-muted-foreground">No sessions in this week.</p>}
        {days
          .filter((day) => day.sessions.length > 0)
          .reverse()
          .map(({ day, seconds: dayTime, sessions: onDay }) => (
            <section key={day}>
              <div className="flex items-baseline justify-between gap-3 pb-2">
                <h3 className="text-sm font-bold">
                  {day === today ? `Today, ${formatDate(day, { month: "long", day: "numeric" })}` : formatLongDay(day)}
                </h3>
                <p className="shrink-0 text-sm font-medium text-muted-foreground tabular-nums">
                  {studyTimeText(dayTime)}
                </p>
              </div>
              <ul>
                {onDay.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    timeZone={timeZone}
                    problem={problem?.id === session.id ? problem.text : null}
                    onDelete={() => remove(session)}
                  />
                ))}
              </ul>
            </section>
          ))}
      </Card>
    </div>
  );
}

/** Every bar has its number above it, so nothing has to be read off an axis. */
function WeekChart({ days, longest, today }: { days: HistoryDay[]; longest: number; today: string }) {
  return (
    <ol aria-label="Study time per day" className="flex items-end gap-2 text-xs font-medium text-muted-foreground">
      {days.map(({ day, seconds }) => (
        <li key={day} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className="sr-only">
            {formatLongDay(day)}: {studyTimeText(seconds)}
          </span>
          {seconds > 0 && (
            <span aria-hidden className="text-foreground tabular-nums">
              {barLabel(seconds)}
            </span>
          )}
          <span
            aria-hidden
            // In high contrast the browser removes the color, and the border still shows the bar.
            className={cn(
              "w-full max-w-11 rounded-t-sm forced-colors:border",
              seconds > 0 ? "bg-art-blue" : "bg-border",
            )}
            style={{ height: seconds > 0 ? `max(4px, ${(seconds / longest) * CHART_REM}rem)` : "3px" }}
          />
          <span aria-hidden className={cn(day === today && "font-extrabold text-foreground")}>
            {formatDate(day, { weekday: "short" })}
          </span>
        </li>
      ))}
    </ol>
  );
}

const ByTask = ({ tasks }: { tasks: TaskTime[] }) => (
  <section className="flex flex-col gap-2 border-t border-border pt-4">
    <h3 className="text-sm font-bold text-muted-foreground">By task</h3>
    <ul className="flex flex-col gap-2 text-sm">
      {tasks.map(({ taskId, title, seconds }) => (
        <li key={taskId} className="flex items-baseline justify-between gap-3">
          <span dir="auto" className="min-w-0 font-medium wrap-anywhere">
            {title ?? "No task"}
          </span>
          <span className="shrink-0 text-muted-foreground tabular-nums">{studyTimeText(seconds)}</span>
        </li>
      ))}
    </ul>
  </section>
);

/** Opens the journal entry about a session, or a new one. */
function AboutSession({ session, name }: { session: HistorySession; name: string }) {
  if (!session.entryId) {
    return (
      <CreateButton
        action={() => writeAboutSessionAction(session.id)}
        label="Write about this session"
        iconLabel={name}
        icon={NotebookPenIcon}
      />
    );
  }
  return (
    <Button variant="ghost" size="icon" asChild>
      <Link href={`/journal/${session.entryId}`} title="Open journal entry" aria-label={`Open journal entry: ${name}`}>
        <BookOpenTextIcon aria-hidden />
      </Link>
    </Button>
  );
}

function SessionRow({
  session,
  timeZone,
  problem,
  onDelete,
}: {
  session: HistorySession;
  timeZone: string;
  /** Why it couldn't be deleted. */
  problem: string | null;
  onDelete: () => void;
}) {
  const { taskTitle, startedAt, endedAt, isFlowtime, workSeconds } = session;
  const deleteId = useId();
  // The heading of the list got the focus meanwhile, and this row can be far below it. Whoever has
  // gone on to something else stays there.
  useEffect(() => {
    const isWaiting = document.activeElement === document.body || document.activeElement?.id === SESSIONS_ID;
    if (problem && isWaiting) focusFirst(deleteId);
  }, [problem, deleteId]);
  const title = taskTitle ?? "No task";
  const time = `${formatTime(startedAt, timeZone)} to ${formatTime(endedAt, timeZone)}`;
  const notes = [
    { term: "Stopped at:", text: session.stoppingPointNote },
    { term: "Next:", text: session.nextActionNote },
  ].filter(({ text }) => text);
  return (
    <li className="flex flex-col gap-2 border-t border-border py-3">
      {/* On a phone the title has the whole width. The study time and the buttons share the line below. */}
      <div className="flex flex-wrap items-center gap-x-3 sm:flex-nowrap sm:items-start">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <h4 dir="auto" className="text-base font-bold wrap-anywhere">
            {title}
          </h4>
          <p className="text-xs font-medium text-muted-foreground tabular-nums">
            {time}
            {isFlowtime && " · Flowtime"}
          </p>
        </div>
        <p className="shrink-0 text-sm font-bold tabular-nums">{studyTimeText(workSeconds)}</p>
        {/* The two buttons stand closer together than the texts. */}
        <div className="ml-auto flex max-sm:-mb-1.5 sm:-my-1.5 sm:ml-0">
          <AboutSession session={session} name={`${title}, ${time}`} />
          <DeleteButton
            id={deleteId}
            name={`session: ${title}, ${time}`}
            question="Delete this session?"
            explanation={`${studyTimeText(workSeconds)} on “${title}” (${time}) and its notes will be deleted. ${session.entryId ? "Your journal entry about it stays. " : ""}This can't be undone.`}
            disabled={false}
            onConfirm={onDelete}
          />
        </div>
      </div>
      {notes.length > 0 && (
        <dl className="flex flex-col gap-1 text-sm">
          {notes.map(({ term, text }) => (
            <div key={term}>
              <dt className="inline font-bold">{term}</dt>{" "}
              <dd dir="auto" className="inline wrap-anywhere whitespace-pre-line">{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {problem && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {problem}
        </Alert>
      )}
    </li>
  );
}
