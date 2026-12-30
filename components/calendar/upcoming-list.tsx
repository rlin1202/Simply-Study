"use client";

import { ClockIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { insetFocusRing } from "@/components/ui/styles";
import type { UpcomingDay } from "@/lib/calendar/upcoming";

import { UpcomingDayCard, upcomingDayName, upcomingDayTarget } from "./upcoming-day";

const FIRST_DAYS = 5;

/**
 * The coming days that have something on them. Home and the calendar both show this list and only
 * differ in how far it looks ahead. Choosing a day shows it in the calendar.
 */
export function UpcomingList({
  days,
  today,
  daysAhead,
  pastDueCount = 0,
  onSelect,
}: {
  days: UpcomingDay[];
  today: string;
  daysAhead: number;
  /** Left out where the past due tasks have a panel of their own. */
  pastDueCount?: number;
  /** For the calendar, which is already open. Without it, each day is a link there. */
  onSelect?: (day: string) => void;
}) {
  const headingId = useId();
  const list = useRef<HTMLOListElement>(null);
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? days : days.slice(0, FIRST_DAYS);
  const hiddenCount = days.length - shown.length;

  // The button goes away once it is pressed, so the keyboard continues at the first new day.
  useEffect(() => {
    if (showsAll) list.current?.querySelectorAll<HTMLElement>("h3 > *")[FIRST_DAYS]?.focus();
  }, [showsAll]);

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-2 rounded-lg bg-muted p-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-2 pt-1">
        <h2 id={headingId} className="text-lg font-extrabold">
          Upcoming
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">Next {daysAhead} days</p>
      </div>
      {pastDueCount > 0 && (
        <Link
          href="/tasks"
          className={`${insetFocusRing} flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-3 text-sm hover:bg-accent hover:text-accent-foreground`}
        >
          <Badge variant="danger" className="tabular-nums">
            <ClockIcon aria-hidden />
            {pastDueCount} {pastDueCount === 1 ? "task" : "tasks"} past due
          </Badge>{" "}
          <span className="font-bold text-primary">Open tasks</span>
        </Link>
      )}
      {days.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Nothing coming up
        </p>
      ) : (
        <ol ref={list} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
          {shown.map(({ day, items }) => (
            <UpcomingDayCard key={day} items={items}>
              {onSelect ? (
                <button type="button" onClick={() => onSelect(day)} className={upcomingDayTarget}>
                  {upcomingDayName(day, today)}
                </button>
              ) : (
                <Link href={`/calendar?date=${day}`} className={upcomingDayTarget}>
                  {upcomingDayName(day, today)}
                </Link>
              )}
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
