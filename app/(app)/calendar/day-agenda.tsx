"use client";

import { cn } from "cn";
import {
  CircleCheckIcon,
  CircleIcon,
  ClockIcon,
  ExternalLinkIcon,
  ListPlusIcon,
  LoaderCircleIcon,
  PencilIcon,
  RepeatIcon,
  RotateCcwIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { insetFocusRing } from "@/components/ui/styles";
import type { CalendarMonthEvent, CalendarTask } from "@/db/queries/calendar";
import { actionError } from "@/lib/action-error";
import { formatDate, formatTime, timeLabel, type DayItem } from "@/lib/calendar/agenda";
import type { EventEntry } from "@/lib/calendar/month";
import { COLUMNS } from "@/lib/tasks/board";
import { isOverdue } from "@/lib/tasks/deadline";
import { toTagColor } from "@/lib/tasks/tag-colors";

import { unarchiveTaskAction, type ActionResult } from "../tasks/actions";
import { taskHref } from "../tasks/use-task-in-address";
import { createTaskFromEventAction, deleteEventAction } from "./actions";
import { hasPassed } from "./item-state";
import { DeleteButton } from "@/components/delete-button";

export const UNREACHABLE = "That didn't save. Check your connection and try again.";

/** The button that opens the form, to return the focus to. */
export const editEventId = (itemKey: string) => `edit-event-${itemKey}`;

/** The week and day views move the focus here, so that what can be done about the item is next. */
export const agendaItem = (itemKey: string) => `[data-item=${JSON.stringify(itemKey)}]`;

const rowTitle = (itemKey: string) => ({ "data-item": itemKey, tabIndex: -1 });

export type CalendarEvent = Pick<
  CalendarMonthEvent,
  | "id"
  | "title"
  | "description"
  | "url"
  | "calendarName"
  | "colorToken"
  | "canBecomeTask"
  | "seriesId"
  | "isOwn"
  | "linkedTask"
> & { repeats: boolean };

/** Everything on one day, in full, with what can be done about it. */
export function DayAgenda({
  day,
  now,
  timeZone,
  items,
  eventsById,
  onEdit,
  onError,
}: {
  day: string;
  /** Null until the browser has told the time. Nothing is past due or over before that. */
  now: number | null;
  timeZone: string;
  items: DayItem<CalendarTask>[];
  eventsById: Map<string, CalendarEvent>;
  /** Only for events made in the app. */
  onEdit: (entry: EventEntry, event: CalendarEvent) => void;
  onError: (message: string | null) => void;
}) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const shouldKeepFocus = useRef(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // The button that was pressed can be gone once the change is in, and its focus with it.
  useEffect(() => {
    if (!shouldKeepFocus.current || busyId !== null) return;
    shouldKeepFocus.current = false;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [items, busyId]);

  function run(event: CalendarEvent, action: () => Promise<ActionResult>, success: string) {
    onError(null);
    setBusyId(event.id);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(success);
        else onError(result.error);
      } catch (reason) {
        onError(actionError(reason, UNREACHABLE));
      }
      shouldKeepFocus.current = true;
      startTransition(() => setBusyId(null));
    });
  }

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-2">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="px-2 pt-1 text-lg font-extrabold">
        {formatDate(day, { weekday: "long", month: "long", day: "numeric" })}
      </h2>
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
                />
              );
            }
            const event = eventsById.get(item.entry.eventId);
            if (!event) return null;
            return (
              <EventRow
                key={item.key}
                event={event}
                time={timeLabel(item.entry, day, timeZone)}
                itemKey={item.key}
                hasPassed={hasPassed(item, now, timeZone)}
                isBusy={busyId === event.id}
                onAdd={() => run(event, () => createTaskFromEventAction(event.id), "Added to your tasks")}
                onRestore={(taskId) =>
                  run(event, () => unarchiveTaskAction(taskId), "Task restored")
                }
                onEdit={() => onEdit(item.entry, event)}
                onDelete={() => {
                  const { occurrence } = item.entry;
                  // A changed date of a series is a row of its own, and needs no key.
                  const remove = () =>
                    occurrence ? deleteEventAction(event.id, occurrence) : deleteEventAction(event.id);
                  run(event, remove, event.seriesId ? "Date deleted" : "Event deleted");
                }}
                onDeleteSeries={(seriesId) =>
                  run(event, () => deleteEventAction(seriesId), "Repeating event deleted")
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

function TaskRow({
  itemKey,
  task,
  now,
  timeZone,
}: {
  itemKey: string;
  task: CalendarTask;
  now: number | null;
  timeZone: string;
}) {
  const time = task.dueAt && formatTime(task.dueAt, timeZone);
  const Icon = task.status === "done" ? CircleCheckIcon : CircleIcon;
  const status = COLUMNS.find((column) => column.status === task.status)?.label;
  return (
    <li className={rowClasses}>
      <h3 {...rowTitle(itemKey)} className="text-base font-bold break-words">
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
      <div className="flex flex-wrap items-center gap-2">
        <Badge>
          <Icon aria-hidden />
          Task · {status}
        </Badge>
        <Button asChild variant="ghost" className="-my-2 -mr-2 ml-auto">
          <Link href={taskHref(task.id)} aria-label={`Open task: ${task.title}`}>
            Open task
          </Link>
        </Button>
      </div>
    </li>
  );
}

function EventRow({
  itemKey,
  event,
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
  time: string;
  hasPassed: boolean;
  isBusy: boolean;
  onAdd: () => void;
  onRestore: (taskId: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onDeleteSeries: (seriesId: string) => void;
}) {
  const { linkedTask, seriesId } = event;
  const busy = { disabled: isBusy, "aria-busy": isBusy };
  return (
    <li className={rowClasses}>
      <h3
        {...rowTitle(itemKey)}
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
        <span className="truncate">{event.calendarName}</span>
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
      <div className="flex flex-wrap items-center gap-2">
        {event.canBecomeTask && !linkedTask && (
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
        {event.isOwn && (
          <Button
            id={editEventId(itemKey)}
            variant="ghost"
            size="icon"
            aria-label={`Edit ${event.title}`}
            className="ml-auto"
            onClick={onEdit}
            disabled={isBusy}
          >
            <PencilIcon aria-hidden />
          </Button>
        )}
        <DeleteButton
          className={event.isOwn ? "" : undefined}
          name={event.title}
          disabled={isBusy}
          onConfirm={onDelete}
          {...(seriesId
            ? {
                question: "Delete a repeating event?",
                explanation: `“${event.title}” can be removed from this date only, or from every date it repeats on.${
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
      className={cn("max-h-40 overflow-y-auto text-sm break-words whitespace-pre-line", insetFocusRing)}
      {...(scrolls && { tabIndex: 0, role: "region", "aria-label": `Description of ${title}` })}
    >
      {children}
    </p>
  );
}

const Spinner = () => <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />;
