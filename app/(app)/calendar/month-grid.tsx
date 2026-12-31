"use client";

import { cn } from "cn";
import { BellIcon, CircleCheckIcon, CircleIcon, ClockIcon, HourglassIcon } from "lucide-react";

import { badgeVariants } from "@/components/ui/badge";
import { insetFocusRing } from "@/components/ui/styles";
import type { CalendarTask } from "@/db/queries/calendar";
import type { Reminder } from "@/db/queries/own-reminders";
import { dayAfterKey, formatDate, type DayItem } from "@/lib/calendar/agenda";
import { toTagColor } from "@/lib/tasks/tag-colors";

import type { CalendarEvent } from "./day-agenda";
import { hasPassed, isLate } from "./item-state";

const MAX_PILLS = 2;
const DAYS_IN_WEEK = 7;

/**
 * Six weeks of days. Only the selected day is a Tab stop, and the arrow keys move from there, so
 * a keyboard user passes the whole grid with one Tab.
 */
export function MonthGrid({
  labelledBy,
  days,
  month,
  today,
  now,
  timeZone,
  selected,
  itemsByDay,
  eventsById,
  remindersById,
  onSelect,
}: {
  labelledBy: string;
  days: string[];
  /** The month to show, such as "2026-01". Days around it are dimmed. */
  month: string;
  today: string;
  /** Null until the browser has told the time. Nothing is past due or over before that. */
  now: number | null;
  timeZone: string;
  selected: string;
  itemsByDay: Map<string, DayItem<CalendarTask>[]>;
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  onSelect: (day: string) => void;
}) {
  const weeks = Array.from({ length: days.length / DAYS_IN_WEEK }, (_, week) =>
    days.slice(week * DAYS_IN_WEEK, (week + 1) * DAYS_IN_WEEK),
  );
  return (
    <div
      role="grid"
      aria-labelledby={labelledBy}
      className="flex min-h-80 flex-col overflow-hidden rounded-md border border-input md:min-h-[540px]"
    >
      <div role="row" className="grid grid-cols-7 bg-secondary text-secondary-foreground">
        {weeks[0].map((day) => (
          <div key={day} role="columnheader" className="p-1.5 text-center text-xs font-medium">
            <span aria-hidden>{formatDate(day, { weekday: "short" })}</span>
            <span className="sr-only">{formatDate(day, { weekday: "long" })}</span>
          </div>
        ))}
      </div>
      {weeks.map((week) => (
        <div key={week[0]} role="row" className="grid flex-1 grid-cols-7">
          {week.map((day) => (
            <DayCell
              key={day}
              day={day}
              isOutside={!day.startsWith(month)}
              isToday={day === today}
              isSelected={day === selected}
              now={now}
              timeZone={timeZone}
              items={itemsByDay.get(day) ?? []}
              eventsById={eventsById}
              remindersById={remindersById}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function DayCell({
  day,
  isOutside,
  isToday,
  isSelected,
  now,
  timeZone,
  items,
  eventsById,
  remindersById,
  onSelect,
}: {
  day: string;
  isOutside: boolean;
  isToday: boolean;
  isSelected: boolean;
  now: number | null;
  timeZone: string;
  items: DayItem<CalendarTask>[];
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  onSelect: (day: string) => void;
}) {
  const hiddenCount = items.length - MAX_PILLS;
  // Reminders only get the room that is left. A daily one would hide an exam otherwise.
  const byWeight = [
    ...items.filter(({ kind }) => kind !== "reminder"),
    ...items.filter(({ kind }) => kind === "reminder"),
  ];
  const lateCount = items.filter((item) => isLate(item, now, timeZone)).length;
  return (
    <div
      role="gridcell"
      tabIndex={isSelected ? 0 : -1}
      aria-selected={isSelected}
      aria-current={isToday ? "date" : undefined}
      data-day={day}
      onClick={() => onSelect(day)}
      onKeyDown={(event) => {
        // Leave the browser's own shortcuts alone, such as Alt and an arrow for Back.
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const next = dayAfterKey(day, event.key);
        if (next === null) return;
        event.preventDefault();
        onSelect(next);
      }}
      className={cn(
        "flex min-h-12 min-w-0 cursor-default flex-col gap-1 border-t border-input p-1 not-first:border-l hover:bg-accent md:min-h-20",
        insetFocusRing,
        isOutside && "bg-muted text-muted-foreground",
        isSelected && "bg-accent text-accent-foreground",
      )}
    >
      <span className="sr-only">
        {formatDate(day, { weekday: "long", month: "long", day: "numeric" })}
        {items.length > 0 && `, ${items.length} ${items.length === 1 ? "item" : "items"}`}
        {lateCount > 0 && `, ${lateCount} past due`}
      </span>
      <span
        aria-hidden
        className={cn(
          "grid size-6 place-content-center rounded-full text-xs font-medium tabular-nums",
          isSelected && "border border-input",
          isToday &&
            "bg-primary text-primary-foreground forced-colors:underline forced-colors:underline-offset-4",
        )}
      >
        {Number(day.slice(-2))}
      </span>
      {/* The agenda lists the same items in full, so a screen reader only hears how many. */}
      {byWeight.slice(0, MAX_PILLS).map((item) => (
        <Pill
          key={item.key}
          item={item}
          eventsById={eventsById}
          remindersById={remindersById}
          isLate={isLate(item, now, timeZone)}
          now={now}
          timeZone={timeZone}
        />
      ))}
      {hiddenCount > 0 && (
        <span aria-hidden className="text-xs font-medium text-muted-foreground tabular-nums">
          +{hiddenCount}
          <span className="max-md:hidden"> more</span>
        </span>
      )}
    </div>
  );
}

/**
 * On a phone a cell has room for about four letters, so the pill is only a bar there. The bar takes
 * the text color, because a badge's fill and border are too faint to be seen without the text.
 * Events are solid, tasks are outlined and reminders are a dot, so that color isn't the only difference. For the same
 * reason a bar doesn't show that its task is past due: only the day's list has room to say it.
 */
function Pill({
  item,
  eventsById,
  remindersById,
  isLate,
  now,
  timeZone,
}: {
  item: DayItem<CalendarTask>;
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  isLate: boolean;
  now: number | null;
  timeZone: string;
}) {
  const event = item.kind === "event" ? eventsById.get(item.entry.eventId) : undefined;
  const task = item.kind === "task" ? item.task : undefined;
  const reminder = item.kind === "reminder" ? remindersById.get(item.entry.reminderId) : undefined;
  const isOver = hasPassed(item, now, timeZone, reminder);
  const TaskIcon = isLate ? ClockIcon : task?.status === "done" ? CircleCheckIcon : CircleIcon;
  return (
    <span
      aria-hidden
      className={cn(
        badgeVariants({ variant: event ? toTagColor(event.colorToken) : "neutral" }),
        "w-full shrink max-md:h-1.5 max-md:border-current max-md:p-0",
        isOver && "border-border bg-transparent text-muted-foreground",
        task ? "max-md:bg-transparent" : "max-md:bg-current max-md:forced-colors:bg-[CanvasText]",
        item.kind === "reminder" && "max-md:w-1.5",
      )}
    >
      {event?.planned && <HourglassIcon className="max-md:hidden" />}
      {reminder && <BellIcon className="max-md:hidden" />}
      {task && <TaskIcon className={cn("max-md:hidden", isLate && "text-status-danger")} />}
      <span className="truncate max-md:hidden">{(event ?? task ?? reminder)?.title}</span>
    </span>
  );
}
