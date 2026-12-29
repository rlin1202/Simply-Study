"use client";

import { useEffect, useId, useRef, useState } from "react";

import { CalendarArt, TasksArt } from "@/components/illustrations/section-icons";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/calendar/agenda";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { UPCOMING_DAYS, type UpcomingDay, type UpcomingItem } from "@/lib/calendar/upcoming";

const FIRST_DAYS = 5;
const MAX_ITEMS = 4;

/** The coming days that have something on them. Choosing one shows it in the calendar. */
export function UpcomingList({
  days,
  today,
  onSelect,
}: {
  days: UpcomingDay[];
  today: string;
  onSelect: (day: string) => void;
}) {
  const headingId = useId();
  const list = useRef<HTMLOListElement>(null);
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? days : days.slice(0, FIRST_DAYS);
  const hiddenCount = days.length - shown.length;

  // The button goes away once it is pressed, so the keyboard continues at the first new day.
  useEffect(() => {
    if (showsAll) list.current?.querySelectorAll("button")[FIRST_DAYS]?.focus();
  }, [showsAll]);

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-2 pt-1">
        <h2 id={headingId} className="text-lg font-extrabold">
          Upcoming
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">Next {UPCOMING_DAYS} days</p>
      </div>
      {days.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Nothing coming up
        </p>
      ) : (
        <ol ref={list} className="flex flex-col gap-2">
          {shown.map(({ day, items }) => (
            <li
              key={day}
              className="relative flex flex-col gap-2 rounded-md border border-border bg-card p-3 text-card-foreground hover:bg-accent hover:text-accent-foreground"
            >
              <h3 className="text-sm font-bold">
                {/* The button covers the whole card, so there is one Tab stop for each day. */}
                <button
                  type="button"
                  onClick={() => onSelect(day)}
                  className="text-left tabular-nums outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                >
                  {dayName(day, today)}
                </button>
              </h3>
              <ul className="flex flex-col gap-2">
                {items.slice(0, MAX_ITEMS).map((item) => (
                  <Item key={item.key} item={item} />
                ))}
                {items.length > MAX_ITEMS && (
                  <li className="text-sm text-muted-foreground tabular-nums">
                    {items.length - MAX_ITEMS} more
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {hiddenCount > 0 && (
        <Button variant="outline" onClick={() => setShowsAll(true)}>
          Show {hiddenCount} more {hiddenCount === 1 ? "day" : "days"}
        </Button>
      )}
    </section>
  );
}

function Item({ item: { kind, title, when } }: { item: UpcomingItem }) {
  const Art = kind === "task" ? TasksArt : CalendarArt;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Art className="size-5" />
      <span className="sr-only">{kind === "task" ? "Task:" : "Event:"}</span>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="line-clamp-2">{title}</span>{" "}
        <span className="block text-xs font-medium text-muted-foreground tabular-nums">{when}</span>
      </span>
    </li>
  );
}

/** "Today, Jan 2", "Tomorrow, Jan 3", then "Sun, Jan 4". */
function dayName(day: string, today: string): string {
  const date = formatDate(day, { month: "short", day: "numeric" });
  if (day === today) return `Today, ${date}`;
  if (day === toDate(toDayNumber(today) + 1)) return `Tomorrow, ${date}`;
  return `${formatDate(day, { weekday: "short" })}, ${date}`;
}
