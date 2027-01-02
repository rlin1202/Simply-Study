"use client";

import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { focusRing } from "@/components/ui/styles";
import type { JournalListItem } from "@/db/queries/journal";
import { daySchema } from "@/lib/calendar/input";
import { formatDay, formatLongDay, formatMonth } from "@/lib/journal/day";
import { moodText } from "@/lib/journal/draft";
import { findByDay, monthOf, weeksOf } from "@/lib/journal/month";

import { EntryLine } from "./entry-line";
import { MoodFace } from "./mood-face";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A pause this long means that a typed date is whole. Until then, its parts can be other real dates. */
export const TYPING_PAUSE_MS = 700;

/**
 * One month with a face on every day that has an entry, and under it a way to look up any day. The
 * arrows and the list of months have only months with entries, so nobody turns empty pages.
 */
export function MoodCalendar({ entries }: { entries: JournalListItem[] }) {
  const id = useId();
  const headingId = `${id}-month`;
  const byDay = new Map<string, JournalListItem[]>();
  for (const entry of entries) {
    const sameDay = byDay.get(entry.entryDate);
    if (sameDay) sameDay.push(entry);
    else byDay.set(entry.entryDate, [entry]);
  }
  // Not always the order of the entries: in another timezone it can still be the day before.
  const days = [...byDay].sort(([a], [b]) => (a < b ? -1 : 1));
  const months = [...new Set(days.map(([day]) => monthOf(day)))];
  // In the address, as `?month=2026-12`, so that an entry can lead to its month. It can be one without
  // entries, such as after its last one was deleted.
  const chosen = useSearchParams()?.get("month");
  const index = chosen && months.includes(chosen) ? months.indexOf(chosen) : months.length - 1;
  const month = months[index];

  /** What the date field holds, and the date that was looked up. */
  const [typed, setTyped] = useState("");
  const [lookedUp, setLookedUp] = useState("");
  // Typing the year 2026 goes through 0002, which is no day to look for.
  const wanted = daySchema.safeParse(lookedUp).data;
  const result = useRef<HTMLDivElement>(null);
  // A date that is picked is whole at once. Only the keyboard changes it part by part.
  const isTyping = useRef(false);
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pause.current), []);

  function showMonth(next: string) {
    setMonth(next);
    lookUp("");
  }
  function lookUp(day: string) {
    clearTimeout(pause.current);
    setTyped(day);
    setLookedUp(day);
    if (byDay.has(day)) setMonth(monthOf(day));
  }
  function type(day: string) {
    if (!isTyping.current) return lookUp(day);
    clearTimeout(pause.current);
    setTyped(day);
    // The result of the date before would be wrong, and an empty status isn't read out.
    setLookedUp("");
    if (day) pause.current = setTimeout(() => lookUp(day), TYPING_PAUSE_MS);
  }
  function showDay(day: string) {
    flushSync(() => lookUp(day));
    // The entries to choose from are below the month, which can be out of view.
    result.current?.querySelector("a")?.focus();
  }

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
        onClick={() => target && showMonth(target)}
      >
        <Icon aria-hidden />
      </Button>
    );
  };

  return (
    <div>
      <div className="flex items-center">
        <p
          id={headingId}
          aria-live="polite"
          className={months.length > 1 ? "sr-only" : "text-lg font-extrabold"}
        >
          {formatMonth(month)}
        </p>
        {months.length > 1 && (
          <>
            <Select value={month} onValueChange={showMonth}>
              <SelectTrigger aria-label="Month" className="mr-1 text-base font-extrabold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {byYear(months).map(({ year, months }) => (
                  <SelectGroup key={year}>
                    <SelectLabel>{year}</SelectLabel>
                    {months.map((option) => (
                      <SelectItem key={option} value={option}>
                        {formatMonth(option)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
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
                  {day && <Day day={day} entries={byDay.get(day)} onChoose={showDay} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-col gap-2 border-t border-journal-line pt-3">
        <Label htmlFor={`${id}-date`}>Find a date</Label>
        {/* The browser's own field: it can be typed in, and a phone opens its own wheels. */}
        <Input
          id={`${id}-date`}
          type="date"
          value={typed}
          // Without it, a year could have six digits.
          max="2199-12-31"
          onKeyDown={(event) => {
            isTyping.current = true;
            if (event.key === "Enter") lookUp(typed);
          }}
          onPointerDown={() => {
            isTyping.current = false;
          }}
          onChange={(event) => type(event.target.value)}
          // Leaving the field ends the typing.
          onBlur={() => {
            isTyping.current = false;
            if (typed !== lookedUp) lookUp(typed);
          }}
          className="w-44 tabular-nums"
        />
        <Found ref={result} day={wanted} {...(wanted ? findByDay(days, wanted) : NOTHING)} />
      </div>
    </div>
  );
}

/** Adds no step to the history, or Back would undo one month at a time. */
const setMonth = (month: string) => window.history.replaceState(null, "", `/journal?month=${month}`);

const NOTHING = { entries: [], before: undefined, after: undefined };

/** The entries on the day, or the nearest ones if it has none. */
function Found({
  ref,
  day,
  entries,
  before,
  after,
}: {
  ref: React.Ref<HTMLDivElement>;
  /** Undefined while there is no whole date. */
  day?: string;
  entries: JournalListItem[];
  before?: JournalListItem;
  after?: JournalListItem;
}) {
  const nearest = [before, after].filter((entry) => entry !== undefined);
  const count = entries.length === 1 ? "1 entry" : `${entries.length} entries`;
  const text =
    entries.length > 0
      ? `${count} on ${formatDay(day!)}`
      : `No entry on ${day && formatDay(day)}. ${nearest.length === 1 ? "The nearest one:" : "The nearest ones:"}`;
  return (
    <div ref={ref}>
      {/* Always present, because screen readers ignore the first text of a new live region. */}
      <p role="status" className="text-sm text-muted-foreground">
        {day && text}
      </p>
      {day && (
        <ul>
          {(entries.length > 0 ? entries : nearest).map((entry) => (
            <EntryLine key={entry.id} entry={entry} withYear />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Months from old to new, as years with their months, the newest first. */
function byYear(months: string[]) {
  const years: { year: string; months: string[] }[] = [];
  for (const month of months.toReversed()) {
    const year = month.slice(0, 4);
    if (years.at(-1)?.year !== year) years.push({ year, months: [] });
    years.at(-1)!.months.push(month);
  }
  return years;
}

/** A day with one entry leads to it. One with several shows its newest mood, and lets the student choose. */
function Day({
  day,
  entries,
  onChoose,
}: {
  day: string;
  entries?: JournalListItem[];
  onChoose: (day: string) => void;
}) {
  const number = Number(day.slice(-2));
  if (!entries) return number;
  const moodLevel = entries.find((entry) => entry.moodLevel !== null)?.moodLevel ?? null;
  const mood = moodLevel === null ? "" : `, mood ${moodText(moodLevel)}`;
  const count = entries.length > 1 ? `, ${entries.length} entries` : "";
  const shared = {
    title: formatLongDay(day),
    "aria-label": `${formatLongDay(day)}${mood}${count}`,
    className: cn(
      "inline-flex size-9 items-center justify-center rounded-full align-middle hover:bg-journal-soft touch:h-11 touch:w-full",
      focusRing,
    ),
  };
  const face =
    moodLevel === null ? (
      <span className="flex size-8 items-center justify-center rounded-full border border-journal-edge bg-journal-soft font-extrabold text-journal">
        {number}
      </span>
    ) : (
      <MoodFace level={moodLevel} className="size-8" />
    );
  if (entries.length === 1) {
    return (
      <Link href={`/journal/${entries[0].id}`} {...shared}>
        {face}
      </Link>
    );
  }
  return (
    <button type="button" onClick={() => onChoose(day)} {...shared}>
      {face}
    </button>
  );
}
