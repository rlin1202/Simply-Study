"use client";

import { useEffect, useId, useRef, useState } from "react";

import { UpcomingDayCard, upcomingDayName, upcomingDayTarget } from "@/components/calendar/upcoming-day";
import { Button } from "@/components/ui/button";
import { UPCOMING_DAYS, type UpcomingDay } from "@/lib/calendar/upcoming";

const FIRST_DAYS = 5;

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
            <UpcomingDayCard key={day} items={items}>
              <button type="button" onClick={() => onSelect(day)} className={upcomingDayTarget}>
                {upcomingDayName(day, today)}
              </button>
            </UpcomingDayCard>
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
