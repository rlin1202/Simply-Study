"use client";

import { cn } from "cn";
import {
  BellIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleIcon,
  ClockIcon,
  ExternalLinkIcon,
  HourglassIcon,
  ListPlusIcon,
  LoaderCircleIcon,
  PencilIcon,
  RepeatIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { insetFocusRing } from "@/components/ui/styles";
import type { CalendarMonthEvent, CalendarTask } from "@/db/queries/calendar";
import type { Reminder } from "@/db/queries/own-reminders";
import { actionError } from "@/lib/action-error";
import { formatDate, formatTime, reminderTime, timeLabel, type DayItem } from "@/lib/calendar/agenda";
import type { EventEntry, LinkedTask } from "@/lib/calendar/month";
import { repeatText } from "@/lib/reminders/display";
import { COLUMNS } from "@/lib/tasks/board";
import { isOverdue } from "@/lib/tasks/deadline";
import { toTagColor } from "@/lib/tasks/tag-colors";

import { deleteReminderAction } from "../reminders/actions";
import { useFinish } from "../reminders/use-finish";
import { unarchiveTaskAction, type ActionResult } from "../tasks/actions";
import type { PlanTarget } from "../tasks/plan-dialog";
import { taskHref } from "../tasks/use-task-in-address";
import { createTaskFromEventAction, deleteEventAction } from "./actions";
import { hasPassed, isDue } from "./item-state";
import { DeleteButton } from "@/components/delete-button";

export const UNREACHABLE = "That didn't save. Check your connection and try again.";

/** The button that opens the form, to return the focus to. */
export const editEventId = (itemKey: string) => `edit-event-${itemKey}`;

/** The button that opens the form for planned time. */
export const planId = (itemKey: string) => `plan-${itemKey}`;

/** The button that opens the form for a reminder. */
export const editReminderId = (itemKey: string) => `edit-${itemKey}`;

/** The week and day views move the focus here, so that what can be done about the item is next. */
export const agendaItem = (itemKey: string) => `[data-item=${JSON.stringify(itemKey)}]`;

/** What can be done about the item. The focus comes here if the button that was pressed is gone. */
const itemActions = (itemKey: string) => ({ "data-actions": itemKey });

const rowTitle = (itemKey: string) => ({ "data-item": itemKey, tabIndex: -1 });

export type CalendarEvent = Pick<
  CalendarMonthEvent,
  | "id"
  | "title"
  | "description"
  | "url"
  | "calendarName"
  | "colorToken"
  | "seriesId"
  | "isOwn"
  | "linkedTask"
> & {
  repeats: boolean;
  /** Set if this is time that was planned for a task, which looks like an event on the grid. */
  planned?: { taskId: string; status: CalendarTask["status"] };
};

/** Everything on one day, in full, with what can be done about it. */
export function DayAgenda({
  day,
  now,
  timeZone,
  items,
  eventsById,
  remindersById,
  onEdit,
  onEditReminder,
  onPlan,
}: {
  day: string;
  /** Null until the browser has told the time. Nothing is past due or over before that. */
  now: number | null;
  timeZone: string;
  items: DayItem<CalendarTask>[];
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  /** Only for events made in the app. */
  onEdit: (entry: EventEntry, event: CalendarEvent) => void;
  onEditReminder: (reminder: Reminder, itemKey: string) => void;
  /** Plans time for a task, or changes the time that was chosen. */
  onPlan: (target: PlanTarget, itemKey: string) => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  /** The row whose button was pressed. */
  const pressedRow = useRef<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Shown here and not at the top of the page, which can be out of sight above a long week.
  const [error, setError] = useState<string | null>(null);
  const { error: finishError, setError: setFinishError, savingId, finish } = useFinish();
  const shownError = error ?? finishError;
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep the braces: newer browsers return a promise, which React would take for a cleanup.
    if (shownError) alert.current?.scrollIntoView?.({ block: "nearest" });
  }, [shownError]);
  const [, startTransition] = useTransition();

  // The button that was pressed can be gone once the change is in, and its focus with it.
  useEffect(() => {
    const row = pressedRow.current;
    if (row === null || busyId !== null || savingId !== null) return;
    pressedRow.current = null;
    if (document.activeElement !== document.body) return;
    // The message is under the heading.
    if (shownError) return heading.current?.focus();
    const actions = document.querySelector(`[data-actions=${JSON.stringify(row)}]`);
    const next = actions?.querySelector<HTMLElement>("a, button");
    if (next) next.focus();
    // The heading can be far above. Whoever adds several classes in a row stays where they are.
    else heading.current?.focus({ preventScroll: true });
  }, [items, busyId, savingId, shownError]);

  function run({ id, itemKey }: { id: string; itemKey: string }, action: () => Promise<ActionResult>, success: string) {
    if (busyId !== null) return;
    setError(null);
    setFinishError(null);
    setBusyId(id);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(success);
        else setError(result.error);
      } catch (reason) {
        setError(actionError(reason, UNREACHABLE));
      }
      pressedRow.current = itemKey;
      startTransition(() => setBusyId(null));
    });
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-2">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="px-2 pt-1 text-lg font-extrabold">
        {formatDate(day, { weekday: "long", month: "long", day: "numeric" })}
      </h2>
      {shownError && (
        <Alert ref={alert} variant="destructive" className="scroll-m-28">
          <CircleAlertIcon aria-hidden />
          {shownError}
        </Alert>
      )}
      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Nothing on this day
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            if (item.kind === "task") {
              return (
                <TaskRow
                  key={item.key}
                  itemKey={item.key}
                  task={item.task}
                  now={now}
                  timeZone={timeZone}
                  onPlan={() =>
                    onPlan({ taskId: item.task.id, title: item.task.title, planned: null }, item.key)
                  }
                />
              );
            }
            if (item.kind === "reminder") {
              const reminder = remindersById.get(item.entry.reminderId);
              if (!reminder) return null;
              const { time } = item.entry;
              return (
                <ReminderRow
                  key={item.key}
                  itemKey={item.key}
                  reminder={reminder}
                  time={reminderTime(item.entry, timeZone)}
                  timeZone={timeZone}
                  isDue={isDue(reminder, item.entry, now)}
                  hasPassed={hasPassed(item, now, timeZone, reminder)}
                  isBusy={busyId === reminder.id || savingId === reminder.id}
                  onDone={(button) => {
                    setError(null);
                    // The button goes away once it is done.
                    pressedRow.current = item.key;
                    finish(reminder, time, button);
                  }}
                  onEdit={() => onEditReminder(reminder, item.key)}
                  onDelete={() =>
                    run({ id: reminder.id, itemKey: item.key }, () => deleteReminderAction(reminder.id), "Reminder deleted")
                  }
                />
              );
            }
            const event = eventsById.get(item.entry.eventId);
            if (!event) return null;
            const { startsAt, endsAt } = item.entry;
            if (event.planned && startsAt && endsAt) {
              const { taskId, status } = event.planned;
              return (
                <PlannedRow
                  key={item.key}
                  itemKey={item.key}
                  title={event.title}
                  taskId={taskId}
                  status={status}
                  time={timeLabel(item.entry, day, timeZone)}
                  hasPassed={hasPassed(item, now, timeZone)}
                  onChange={() =>
                    onPlan(
                      { taskId, title: event.title, planned: { id: event.id, startsAt, endsAt } },
                      item.key,
                    )
                  }
                />
              );
            }
            const { occurrence } = item.entry;
            // Not the id of the event, which can have two dates on one day.
            const row = { id: item.key, itemKey: item.key };
            return (
              <EventRow
                key={item.key}
                event={event}
                linkedTask={item.entry.linkedTask ?? event.linkedTask}
                time={timeLabel(item.entry, day, timeZone)}
                itemKey={item.key}
                hasPassed={hasPassed(item, now, timeZone)}
                isBusy={busyId === item.key}
                onAdd={() =>
                  occurrence
                    ? run(row, () => createTaskFromEventAction(event.id, occurrence), "This date was added to your tasks")
                    : run(row, () => createTaskFromEventAction(event.id), "Added to your tasks")
                }
                onRestore={(taskId) =>
                  run(row, () => unarchiveTaskAction(taskId), "Task restored")
                }
                onEdit={() => onEdit(item.entry, event)}
                onDelete={() => {
                  // A changed date of a series is a row of its own, and needs no key.
                  const remove = () =>
                    occurrence ? deleteEventAction(event.id, occurrence) : deleteEventAction(event.id);
                  run(row, remove, event.seriesId ? "Date deleted" : "Event deleted");
                }}
                onDeleteSeries={(seriesId) =>
                  run(row, () => deleteEventAction(seriesId), "Repeating event deleted")
                }
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}

const rowClasses = "flex flex-col gap-2 rounded-md border border-border bg-card p-4 text-card-foreground";

const statusLabel = (status: CalendarTask["status"]) =>
  COLUMNS.find((column) => column.status === status)?.label;

const OpenTask = ({ id, title }: { id: string; title: string }) => (
  <Button asChild variant="ghost">
    <Link href={taskHref(id)} aria-label={`Open task: ${title}`}>
      Open task
    </Link>
  </Button>
);

function PlannedRow({
  itemKey,
  title,
  taskId,
  status,
  time,
  hasPassed,
  onChange,
}: {
  itemKey: string;
  title: string;
  taskId: string;
  status: CalendarTask["status"];
  time: string;
  hasPassed: boolean;
  onChange: () => void;
}) {
  return (
    <li className={rowClasses}>
      <h3
        {...rowTitle(itemKey)}
        dir="auto"
        className={cn("text-base font-bold break-words", hasPassed && "text-muted-foreground")}
      >
        {title}
      </h3>
      <p className="text-sm text-muted-foreground tabular-nums">
        {hasPassed ? `${time} · Over` : time}
      </p>
      <Badge>
        <HourglassIcon aria-hidden />
        Planned time · {statusLabel(status)}
      </Badge>
      <div className="-mx-4 -mb-2 flex items-center justify-between">
        <OpenTask id={taskId} title={title} />
        <Button
          id={planId(itemKey)}
          variant="ghost"
          size="icon"
          aria-label={`Change planned time: ${title}`}
          className="mr-2"
          onClick={onChange}
        >
          <PencilIcon aria-hidden />
        </Button>
      </div>
    </li>
  );
}

function TaskRow({
  itemKey,
  task,
  now,
  timeZone,
  onPlan,
}: {
  itemKey: string;
  task: CalendarTask;
  now: number | null;
  timeZone: string;
  onPlan: () => void;
}) {
  const time = task.dueAt && formatTime(task.dueAt, timeZone);
  const Icon = task.status === "done" ? CircleCheckIcon : CircleIcon;
  return (
    <li className={rowClasses}>
      <h3 {...rowTitle(itemKey)} dir="auto" className="text-base font-bold break-words">
        {task.title}
      </h3>
      {now !== null && isOverdue(task, now, timeZone) ? (
        <Badge variant="danger" className="tabular-nums">
          <ClockIcon aria-hidden />
          Past due{time && ` · ${time}`}
        </Badge>
      ) : (
        // As high as the badge, which can take its place once the time is known.
        <p className="min-h-5.5 text-sm text-muted-foreground tabular-nums">
          {time ? `Due ${time}` : "Due this day"}
        </p>
      )}
      <Badge>
        <Icon aria-hidden />
        Task · {statusLabel(task.status)}
      </Badge>
      <div className="-mx-4 -mb-2 flex flex-wrap items-center">
        <OpenTask id={task.id} title={task.title} />
        {task.status !== "done" && (
          <Button
            id={planId(itemKey)}
            variant="ghost"
            aria-label={`Plan time: ${task.title}`}
            onClick={onPlan}
          >
            Plan time
          </Button>
        )}
      </div>
    </li>
  );
}

function ReminderRow({
  itemKey,
  reminder,
  time,
  timeZone,
  isDue,
  hasPassed,
  isBusy,
  onDone,
  onEdit,
  onDelete,
}: {
  itemKey: string;
  reminder: Reminder;
  time: string;
  timeZone: string;
  isDue: boolean;
  hasPassed: boolean;
  isBusy: boolean;
  /** Gets the id of the button, for when it is undone. */
  onDone: (button: string) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { title } = reminder;
  const repeat = repeatText(reminder, timeZone);
  const doneId = `done-${itemKey}`;
  return (
    <li className={rowClasses}>
      <h3
        {...rowTitle(itemKey)}
        dir="auto"
        className={cn("text-base font-bold break-words", hasPassed && "text-muted-foreground")}
      >
        {title}
      </h3>
      <p className="text-sm text-muted-foreground tabular-nums">
        {hasPassed ? `${time} · Over` : time}
      </p>
      {repeat && (
        <p className="flex items-start gap-1.5 text-sm text-muted-foreground tabular-nums">
          <RepeatIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {repeat}
        </p>
      )}
      <Badge variant={isDue ? "info" : "neutral"}>
        <BellIcon aria-hidden />
        {isDue ? "Reminder · Due" : "Reminder"}
      </Badge>
      <div {...itemActions(itemKey)} className="flex flex-wrap items-center gap-2">
        {isDue && (
          <Button
            id={doneId}
            variant="outline"
            aria-label={`Done: ${title}`}
            aria-busy={isBusy}
            onClick={(event) => {
              // The second click of a double click could land on something else.
              if (event.detail <= 1) onDone(doneId);
            }}
          >
            {isBusy && <Spinner />}
            Done
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button
            id={editReminderId(itemKey)}
            variant="ghost"
            size="icon"
            aria-label={`Edit ${title}`}
            onClick={onEdit}
            disabled={isBusy}
          >
            <PencilIcon aria-hidden />
          </Button>
          <DeleteButton
            className=""
            name={title}
            disabled={isBusy}
            question="Delete this reminder?"
            explanation={`“${title}” won't remind you anymore${repeat ? ", on any date" : ""}. This can't be undone.`}
            onConfirm={onDelete}
          />
        </div>
      </div>
    </li>
  );
}

function EventRow({
  itemKey,
  event,
  linkedTask,
  time,
  hasPassed,
  isBusy,
  onAdd,
  onRestore,
  onEdit,
  onDelete,
  onDeleteSeries,
}: {
  itemKey: string;
  event: CalendarEvent;
  /** The task made from it, or from this date of it. */
  linkedTask: LinkedTask | null;
  time: string;
  hasPassed: boolean;
  isBusy: boolean;
  onAdd: () => void;
  onRestore: (taskId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeleteSeries: (seriesId: string) => void;
}) {
  const { seriesId } = event;
  // Not disabled, because that would take the focus from the button.
  const busy = { "aria-busy": isBusy };
  return (
    <li className={rowClasses}>
      <h3
        {...rowTitle(itemKey)}
        dir="auto"
        className={cn("text-base font-bold break-words", hasPassed && "text-muted-foreground")}
      >
        {event.title}
      </h3>
      <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground tabular-nums">
        {hasPassed ? `${time} · Over` : time}
        {event.seriesId && (
          <span className="flex items-center gap-1.5">
            <RepeatIcon aria-hidden className="size-3.5" />
            {event.repeats ? "Repeats" : "Changed date of a repeating event"}
          </span>
        )}
      </p>
      <Badge variant={toTagColor(event.colorToken)}>
        <span dir="auto" className="truncate">{event.calendarName}</span>
      </Badge>
      {event.description && (
        <Description title={event.title}>{event.description}</Description>
      )}
      {event.url && (
        <a
          href={event.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open link for ${event.title} in a new tab`}
          className="flex w-fit items-center gap-1.5 text-sm text-primary underline touch:min-h-11"
        >
          Open link
          <ExternalLinkIcon aria-hidden className="size-3.5" />
        </a>
      )}
      <div {...itemActions(itemKey)} className="flex flex-wrap items-center gap-2">
        {!linkedTask && (
          <Button
            variant="outline"
            aria-label={`Add to tasks: ${event.title}`}
            onClick={onAdd}
            {...busy}
          >
            {isBusy ? <Spinner /> : <ListPlusIcon aria-hidden />}
            Add to tasks
          </Button>
        )}
        {linkedTask?.isArchived && (
          <Button
            variant="outline"
            aria-label={`Restore task: ${event.title}`}
            onClick={() => onRestore(linkedTask.id)}
            {...busy}
          >
            {isBusy ? <Spinner /> : <RotateCcwIcon aria-hidden />}
            Restore task
          </Button>
        )}
        {linkedTask && !linkedTask.isArchived && (
          <Button asChild variant="outline">
            <Link href={taskHref(linkedTask.id)} aria-label={`In your tasks: ${event.title}`}>
              <CircleCheckIcon aria-hidden />
              In your tasks
            </Link>
          </Button>
        )}
        {/* Together, also where the row is too narrow for the button before them. */}
        <div className="ml-auto flex gap-2">
          {event.isOwn && (
            <Button
              id={editEventId(itemKey)}
              variant="ghost"
              size="icon"
              aria-label={`Edit ${event.title}`}
              onClick={onEdit}
              disabled={isBusy}
            >
              <PencilIcon aria-hidden />
            </Button>
          )}
          <DeleteButton
            className=""
            name={event.title}
            disabled={isBusy}
            onConfirm={onDelete}
            {...(seriesId
              ? {
                  question: "Delete a repeating event?",
                  explanation: `“${event.title}” can be removed from this date only, or from every date it repeats on. Tasks you made from it stay.${
                    event.isOwn ? " This can't be undone." : ""
                  }`,
                  confirmLabel: "Delete this date",
                  alternative: { label: "Delete all dates", onConfirm: () => onDeleteSeries(seriesId) },
                }
              : {
                  question: "Delete this event?",
                  explanation: `“${event.title}” will be removed from your calendar. A task you made from it stays.${
                    event.isOwn ? " This can't be undone." : ""
                  }`,
                })}
          />
        </div>
      </div>
    </li>
  );
}

/** A long one scrolls on its own, so the keyboard must be able to reach it. A short one doesn't. */
function Description({ title, children }: { title: string; children: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // The number of lines changes with the width.
    const observer = new ResizeObserver(() =>
      setScrolls(element.scrollHeight > element.clientHeight),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <p
      ref={ref}
      className={cn("max-h-40 overflow-y-auto text-sm break-words whitespace-pre-line [unicode-bidi:plaintext]", insetFocusRing)}
      {...(scrolls && { tabIndex: 0, role: "region", "aria-label": `Description of ${title}` })}
    >
      {children}
    </p>
  );
}

const Spinner = () => <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />;
