"use client";

import { LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import { FormError } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { useNow } from "@/lib/hooks/use-now";
import { dayOf, dueAt, nextAt } from "@/lib/reminders/display";
import { useLatestReminders, useShareReminders, type LoadedReminders } from "@/lib/reminders/latest";

import { ReminderText } from "../reminders/reminder-text";
import { useFinish } from "../reminders/use-finish";
import { cardRow, HomePanel } from "./home-card";

/** Reminders that are due, then the ones that come later today. Nothing at all without any. */
export function RemindersPanel({
  loaded,
  max,
  today,
  timeZone,
}: {
  loaded: LoadedReminders;
  max: number;
  today: string;
  timeZone: string;
}) {
  const id = useId();
  const now = useNow();
  useShareReminders(loaded);
  const reminders = useLatestReminders(loaded);
  const { error, savingId, finish } = useFinish();

  const rows = reminders.map((reminder) => ({ reminder, due: dueAt(reminder, now) }));
  const due = rows.filter((row) => row.due);
  const later = rows.filter(({ reminder, due }) => {
    const next = nextAt(reminder, now);
    return !due && next && dayOf(reminder, next, timeZone) === today;
  });
  const listed = [...due, ...later];
  const doneButton = (reminderId: string) => `${id}-done-${reminderId}`;
  useFocusFallback(due.length, ...(due.length > 0 ? [doneButton(due[0].reminder.id)] : []), "main-content");

  if (listed.length === 0 && !error) return null;
  return (
    <HomePanel title="Reminders" link={{ href: "/reminders", label: "All reminders" }}>
      {error && (
        <div className="p-3">
          <FormError>{error}</FormError>
        </div>
      )}
      <ul className="divide-y divide-border">
        {listed.slice(0, max).map(({ reminder, due }) => (
          <li key={reminder.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className="flex min-w-0 grow basis-52">
              <ReminderText {...{ reminder, due, now, today, timeZone }} />
            </span>
            {due && (
              <Button
                id={doneButton(reminder.id)}
                variant="outline"
                className="ml-auto"
                aria-label={`Done: ${reminder.title}`}
                aria-busy={savingId === reminder.id}
                onClick={(event) => {
                  // The rows move up, so a second click could land on the next reminder.
                  if (event.detail <= 1) finish(reminder, due, doneButton(reminder.id));
                }}
              >
                {savingId === reminder.id && (
                  <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
                )}
                Done
              </Button>
            )}
          </li>
        ))}
        {listed.length > max && (
          <li>
            <Link href="/reminders" className={`${cardRow} text-muted-foreground tabular-nums`}>
              {listed.length - max} more today
            </Link>
          </li>
        )}
      </ul>
    </HomePanel>
  );
}
