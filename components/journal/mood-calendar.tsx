"use client";

import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { focusRing } from "@/components/ui/styles";
import { formatLongDay, formatMonth } from "@/lib/journal/day";
import { moodText } from "@/lib/journal/draft";
import { monthOf, weeksOf } from "@/lib/journal/month";

import { MoodFace } from "./mood-face";

export type CalendarEntry = { id: string; entryDate: string; moodLevel: number | null };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * One month with a face on every day that has an entry. The arrows go to the next month that has
 * one, so nobody turns empty pages. A day with several entries leads to its newest and shows the
 * newest mood, which can be from an earlier one.
 */
export function MoodCalendar({ entries }: { entries: CalendarEntry[] }) {
  const headingId = useId();
  const byDay = new Map<string, CalendarEntry[]>();
  for (const entry of entries) {
    const sameDay = byDay.get(entry.entryDate);
    if (sameDay) sameDay.push(entry);
    else byDay.set(entry.entryDate, [entry]);
  }
  const months = [...new Set(entries.map(({ entryDate }) => monthOf(entryDate)))].sort();
  const [chosen, setChosen] = useState<string | null>(null);
  // The month can be gone after its last entry was deleted.
  const index = chosen && months.includes(chosen) ? months.indexOf(chosen) : months.length - 1;
  const month = months[index];

  const arrow = (step: -1 | 1, label: string, Icon: typeof ChevronLeftIcon) => {
    const target = months[index + step];
    return (
      <Button
        variant="ghost"
        size="icon"
        // A disabled button would drop the keyboard focus at the last month.
        aria-disabled={!target}
        aria-label={target ? `${label} month with entries, ${formatMonth(target)}` : `No ${label.toLowerCase()} entries`}
        className="aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
        onClick={() => target && setChosen(target)}
      >
        <Icon aria-hidden />
      </Button>
    );
  };

  return (
    <div>
      <div className="flex items-center">
        <p id={headingId} aria-live="polite" className="flex-1 text-lg font-extrabold">
          {formatMonth(month)}
        </p>
        {months.length > 1 && (
          <>
            {arrow(-1, "Earlier", ChevronLeftIcon)}
            {arrow(1, "Later", ChevronRightIcon)}
          </>
        )}
      </div>
      <table aria-labelledby={headingId} className="w-full table-fixed text-center text-sm tabular-nums">
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" className="h-8 text-xs font-bold text-muted-foreground">
                <span aria-hidden>{day[0]}</span>
                <span className="sr-only">{day}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week, i) => (
            <tr key={i}>
              {week.map((day, j) => (
                <td key={j} className="h-10 p-0 text-muted-foreground touch:h-11">
                  {day && <Day day={day} entries={byDay.get(day)} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Day({ day, entries }: { day: string; entries?: CalendarEntry[] }) {
  const number = Number(day.slice(-2));
  if (!entries) return number;
  const [{ id }] = entries;
  const moodLevel = entries.find((entry) => entry.moodLevel !== null)?.moodLevel ?? null;
  const mood = moodLevel === null ? "" : `, mood ${moodText(moodLevel)}`;
  const count = entries.length > 1 ? `, newest of ${entries.length} entries` : "";
  return (
    <Link
      href={`/journal/${id}`}
      title={formatLongDay(day)}
      aria-label={`${formatLongDay(day)}${mood}${count}`}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-full align-middle hover:bg-journal-soft touch:h-11 touch:w-full",
        focusRing,
      )}
    >
      {moodLevel === null ? (
        <span className="flex size-8 items-center justify-center rounded-full border border-journal-edge bg-journal-soft font-extrabold text-journal">
          {number}
        </span>
      ) : (
        <MoodFace level={moodLevel} className="size-8" />
      )}
    </Link>
  );
}
