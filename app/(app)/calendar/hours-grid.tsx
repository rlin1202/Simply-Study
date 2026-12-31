"use client";

import { cn } from "cn";
import { BellIcon, CircleCheckIcon, CircleIcon, ClockIcon, HourglassIcon } from "lucide-react";
import { useMemo } from "react";

import { badgeVariants } from "@/components/ui/badge";
import { focusRing, insetFocusRing } from "@/components/ui/styles";
import type { CalendarTask } from "@/db/queries/calendar";
import type { Reminder } from "@/db/queries/own-reminders";
import { formatDate, formatTime, reminderTime, timeLabel, type DayItem } from "@/lib/calendar/agenda";
import {
  hoursToShow,
  placeSideBySide,
  spanOn,
  weekOf,
  type Placed,
  type Span,
} from "@/lib/calendar/day-layout";
import { TimeZones } from "@/lib/ics/time";
import { toTagColor } from "@/lib/tasks/tag-colors";

import type { CalendarEvent } from "./day-agenda";
import { hasPassed, isLate } from "./item-state";

type Item = DayItem<CalendarTask>;
type Block = { item: Item; span: Span };

const hourName = (hour: number) => `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;

/**
 * Days as columns with their hours from top to bottom. Each day is a section with lists in order of
 * time, so it can be read without knowing how it is drawn. On phones only the selected day shows,
 * and the strip of the week above it leads to the others.
 */
export function HoursGrid({
  view,
  today,
  now,
  timeZone,
  selected,
  itemsByDay,
  eventsById,
  remindersById,
  onSelect,
  onOpen,
}: {
  view: "week" | "day";
  today: string;
  /** Null until the browser has told the time. Nothing is past due or over before that. */
  now: number | null;
  timeZone: string;
  selected: string;
  itemsByDay: Map<string, Item[]>;
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  onSelect: (day: string) => void;
  /** Shows an item with everything that can be done about it. */
  onOpen: (day: string, itemKey: string) => void;
}) {
  const week = weekOf(selected);
  const isWeek = view === "week";
  const days = useMemo(() => {
    const zones = new TimeZones();
    return (isWeek ? weekOf(selected) : [selected]).map((day) => {
      const wholeDay: Item[] = [];
      const timed: Block[] = [];
      for (const item of itemsByDay.get(day) ?? []) {
        const span = spanOn(item, day, timeZone, zones);
        if (span) timed.push({ item, span });
        else wholeDay.push(item);
      }
      return {
        day,
        wholeDay,
        spans: timed.map(({ span }) => span),
        blocks: placeSideBySide(timed.map(({ item, span }) => ({ item, ...span }))),
      };
    });
  }, [isWeek, selected, itemsByDay, timeZone]);
  const { first, last } = hoursToShow(days.flatMap(({ spans }) => spans));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const minuteNow =
    now === null ? null : (new TimeZones().toWallTime(new Date(now), timeZone) / 60_000) % 1_440;

  return (
    <div className="flex flex-col gap-3 [--hour:3rem] touch:[--hour:3.5rem]">
      <ul aria-label="Days of this week" className={cn("grid grid-cols-7 gap-1", isWeek && "md:hidden")}>
        {week.map((day) => (
          <li key={day}>
            <DayButton
              day={day}
              isToday={day === today}
              isSelected={day === selected}
              count={itemsByDay.get(day)?.length ?? 0}
              onSelect={onSelect}
            />
          </li>
        ))}
      </ul>
      <div
        className={cn(
          // Clipped and not hidden: the names of the days stick to the window while the hours scroll.
          "grid grid-cols-[auto_minmax(0,1fr)] overflow-clip rounded-md border border-input",
          isWeek ? "grid-rows-[auto_auto_auto] md:grid-rows-[3.75rem_auto_auto] md:grid-cols-[auto_repeat(7,minmax(0,1fr))]" : "grid-rows-[auto_auto]",
        )}
      >
        <div aria-hidden className={cn("grid grid-rows-subgrid text-xs text-muted-foreground tabular-nums", isWeek ? "row-span-3" : "row-span-2")}>
          {isWeek && <span className={cn(stickyRow, "max-md:hidden")} />}
          <div className="col-start-1 row-start-[-2] pt-2">
            {hours.map((hour) => (
              <div key={hour} className="h-(--hour) pr-1.5 pl-1.5 text-right">
                <span className="relative -top-2">{hourName(hour)}</span>
              </div>
            ))}
          </div>
        </div>
        {days.map(({ day, wholeDay, blocks }) => (
          <DayColumn
            key={day}
            day={day}
            isWeek={isWeek}
            isToday={day === today}
            isSelected={day === selected}
            wholeDay={wholeDay}
            blocks={blocks}
            hours={hours}
            minuteNow={day === today ? minuteNow : null}
            now={now}
            timeZone={timeZone}
            eventsById={eventsById}
            remindersById={remindersById}
            onSelect={onSelect}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The names of the days, under the top bar if there is one. The row spans the whole grid, because
 * something sticky can't leave its own area.
 */
const stickyRow =
  "top-12 z-10 col-start-1 row-span-full self-start bg-secondary very-low:top-0 md:sticky md:h-15 lg:top-0";

const longName = (day: string) => formatDate(day, { weekday: "long", month: "long", day: "numeric" });

/** One day in the strip, or over its column. */
function DayButton({
  day,
  isToday,
  isSelected,
  count,
  onSelect,
  className,
}: {
  day: string;
  isToday: boolean;
  isSelected: boolean;
  count: number;
  onSelect: (day: string) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-day={day}
      aria-pressed={isSelected}
      aria-current={isToday ? "date" : undefined}
      onClick={() => onSelect(day)}
      className={cn(
        focusRing,
        "flex min-h-11 w-full flex-col items-center gap-0.5 rounded-md p-1 text-xs font-medium hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground",
        className,
      )}
    >
      {formatDate(day, { weekday: "short" })}{" "}
      <span
        className={cn(
          "grid size-6 place-content-center rounded-full tabular-nums",
          isSelected && "border border-input",
          isToday &&
            "bg-primary text-primary-foreground forced-colors:underline forced-colors:underline-offset-4",
        )}
      >
        {Number(day.slice(-2))}
      </span>
      {/* Spoken after what is visible, so that voice control finds the button by it. */}
      <span className="sr-only">
        {` ${formatDate(day, { month: "long" })}`}
        {count > 0 && `, ${count} ${count === 1 ? "item" : "items"}`}
      </span>
      <span className={cn("size-1.5 rounded-full", count > 0 && "bg-muted-foreground forced-colors:bg-[CanvasText]")} />
    </button>
  );
}

function DayColumn({
  day,
  isWeek,
  isToday,
  isSelected,
  wholeDay,
  blocks,
  hours,
  minuteNow,
  now,
  timeZone,
  eventsById,
  remindersById,
  onSelect,
  onOpen,
}: {
  day: string;
  isWeek: boolean;
  isToday: boolean;
  isSelected: boolean;
  wholeDay: Item[];
  blocks: Placed<{ item: Item }>[];
  hours: number[];
  minuteNow: number | null;
  now: number | null;
  timeZone: string;
  eventsById: Map<string, CalendarEvent>;
  remindersById: Map<string, Reminder>;
  onSelect: (day: string) => void;
  onOpen: (day: string, itemKey: string) => void;
}) {
  const itemProps = (item: Item) => {
    const reminder = item.kind === "reminder" ? remindersById.get(item.entry.reminderId) : undefined;
    return {
      item,
      day,
      timeZone,
      event: item.kind === "event" ? eventsById.get(item.entry.eventId) : undefined,
      reminder,
      isLate: isLate(item, now, timeZone),
      hasPassed: hasPassed(item, now, timeZone, reminder),
      onOpen: () => onOpen(day, item.key),
    };
  };
  const firstMinute = hours[0] * 60;
  const lastMinute = firstMinute + hours.length * 60;
  const topOf = (minute: number) => `calc(var(--hour) * ${(minute - firstMinute) / 60})`;
  return (
    <section
      aria-label={`${longName(day)}, by the hour`}
      className={cn(
        "grid min-w-0 grid-rows-subgrid border-l border-input",
        isWeek ? "row-span-3" : "row-span-2",
        isWeek && !isSelected && "max-md:hidden",
      )}
    >
      <h3 className={cn(isWeek ? stickyRow : "sr-only")}>
        {isWeek ? (
          <>
            <span className="sr-only md:hidden">{longName(day)}</span>
            <DayButton
              day={day}
              isToday={isToday}
              isSelected={isSelected}
              count={wholeDay.length + blocks.length}
              onSelect={onSelect}
              className={cn(insetFocusRing, "h-full rounded-none max-md:hidden")}
            />
          </>
        ) : (
          longName(day)
        )}
      </h3>
      <div className="col-start-1 row-start-[-3] min-h-2 min-w-0 border-b border-input p-1">
        {wholeDay.length > 0 && (
          <ul aria-label="Whole day" className="flex flex-col gap-1">
            {wholeDay.map((item) => (
              <li key={item.key} className="min-w-0">
                <ItemButton {...itemProps(item)} className="min-h-6 justify-center touch:min-h-11" />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="relative col-start-1 row-start-[-2] mt-2">
        {hours.map((hour) => (
          <div key={hour} className="h-(--hour) border-t border-border" />
        ))}
        {blocks.length > 0 && (
          <ul aria-label="By time" className="absolute inset-0">
          {blocks.map(({ item, start, end, column, columns }) => (
            <li
              key={item.key}
              className="@container absolute p-px"
              style={{
                top: topOf(start),
                height: `calc(var(--hour) * ${(end - start) / 60})`,
                left: `${(column / columns) * 100}%`,
                width: `${100 / columns}%`,
              }}
            >
              <ItemButton {...itemProps(item)} showsTime={end - start >= 45} className="h-full" />
            </li>
          ))}
          </ul>
        )}
          {minuteNow !== null && minuteNow >= firstMinute && minuteNow <= lastMinute && (
            <div
              className="pointer-events-none absolute inset-x-0 h-0.5 bg-primary forced-colors:bg-[Highlight]"
              style={{ top: topOf(minuteNow) }}
            />
          )}
      </div>
    </section>
  );
}

function timeOf(item: Item, day: string, timeZone: string): string {
  if (item.kind === "event") return timeLabel(item.entry, day, timeZone);
  if (item.kind === "reminder") return reminderTime(item.entry, timeZone);
  return item.task.dueAt ? `Due ${formatTime(item.task.dueAt, timeZone)}` : "Due this day";
}

/** Events are filled, and tasks and reminders have an icon, so that color isn't the only difference. */
function ItemButton({
  item,
  day,
  timeZone,
  event,
  reminder,
  isLate,
  hasPassed,
  showsTime = false,
  onOpen,
  className,
}: {
  item: Item;
  day: string;
  timeZone: string;
  event: CalendarEvent | undefined;
  reminder: Reminder | undefined;
  isLate: boolean;
  hasPassed: boolean;
  showsTime?: boolean;
  onOpen: () => void;
  className?: string;
}) {
  const task = item.kind === "task" ? item.task : undefined;
  const title = (event ?? task ?? reminder)?.title;
  const kind = task ? "task, " : reminder ? "reminder, " : event?.planned ? "planned time, " : "";
  const TaskIcon = isLate ? ClockIcon : task?.status === "done" ? CircleCheckIcon : CircleIcon;
  const time = timeOf(item, day, timeZone);
  const [start, end] = time.split(" to ");
  const state = isLate ? ", past due" : hasPassed ? ", over" : "";
  return (
    <button
      type="button"
      aria-label={`${title}, ${kind}${time}${state}`}
      onClick={onOpen}
      className={cn(
        badgeVariants({ variant: event ? toTagColor(event.colorToken) : "neutral" }),
        insetFocusRing,
        // Clear of the bars at the top when the keyboard goes back up.
        "scroll-mt-28 flex w-full min-w-0 flex-col items-stretch justify-start gap-0 overflow-hidden rounded-sm border-input px-1.5 text-left hover:border-current",
        hasPassed && "bg-card text-muted-foreground",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1">
        {event?.planned && <HourglassIcon aria-hidden className="size-3.5 shrink-0" />}
        {reminder && <BellIcon aria-hidden className="size-3.5 shrink-0" />}
        {task && <TaskIcon aria-hidden className={cn("size-3.5 shrink-0", isLate && "text-status-danger")} />}
        <span dir="auto" className="truncate">{title}</span>
      </span>{" "}
      {showsTime && (
        // Half a time would be wrong to read, so a narrow block only shows where it stands.
        <span className="hidden font-medium whitespace-nowrap tabular-nums @min-[6rem]:block">
          {start}
          {end && <span className="hidden @min-[9.5rem]:inline"> to {end}</span>}
        </span>
      )}
    </button>
  );
}
