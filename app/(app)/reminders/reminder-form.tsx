"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Reminder } from "@/db/queries/own-reminders";
import { actionError } from "@/lib/action-error";
import { toTiming, toWhen } from "@/lib/calendar/event-time";
import { movedDays, NO_REPEAT } from "@/lib/calendar/repeat";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";
import { noteSaved } from "@/lib/reminders/latest";
import { ALL_DAY_TIME } from "@/lib/reminders/times";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import { RepeatFields } from "../calendar/repeat-fields";
import type { ActionError } from "../tasks/actions";
import { DayField } from "../tasks/day-field";
import { TimeField } from "../tasks/time-field";
import { createReminderAction, updateReminderAction } from "./actions";

const UNREACHABLE = "Couldn't save. Check your connection and try again. Your text is still here.";

/** The day and the time in the form at first: as saved, or a day without a time. */
function firstWhen(reminder: Reminder | null, day: string | undefined, timeZone: string) {
  if (!reminder) return { day: day ?? dayIn(timeZone, new Date()), time: "" };
  const { startsAt, timezone, isAllDay } = reminder;
  const { startDay, startTime } = toWhen(
    { isAllDay: false, startDate: null, endDate: null, startsAt, endsAt: startsAt, timezone },
    timeZone,
  );
  return { day: startDay, time: isAllDay ? "" : partsToText(toParts(startTime)) };
}

/** What leaving the time empty means. `now` is null until the browser has told the time. */
function allDayHint(day: string, timeZone: string, now: number | null): string {
  if (now !== null) {
    const nineAm = toTiming(
      { isAllDay: false, startDay: day, startTime: ALL_DAY_TIME, endDay: day, endTime: ALL_DAY_TIME },
      timeZone,
    );
    const isToday = dayIn(timeZone, new Date(now)) === day;
    if (isToday && nineAm.ok && nineAm.timing.startsAt!.getTime() <= now) {
      return "Without a time, it is due right away today. An email only goes out at 9 AM, so not today.";
    }
  }
  return "Without a time, it comes up at 9 AM on that day.";
}

export function ReminderForm({
  reminder,
  day,
  timeZone: profileZone,
  onDirty,
  onSaved,
}: {
  reminder: Reminder | null;
  /** The day that a new one starts with. Today if it is left out. */
  day?: string;
  timeZone: string;
  onDirty: () => void;
  /** Gets the day that was chosen. */
  onSaved: (day: string) => void;
}) {
  const id = useId();
  // It repeats on the clock and the weekdays of its own zone, so the form shows those. The profile
  // can have moved to another zone since.
  const timeZone = reminder?.timezone ?? profileZone;
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [when, setWhen] = useState(() => firstWhen(reminder, day, timeZone));
  const now = useNow();
  const [repeat, setRepeat] = useState(reminder?.repeat ?? NO_REPEAT);
  const [byEmail, setByEmail] = useState(reminder?.byEmail ?? true);
  const [error, setError] = useState<ActionError | null>(null);
  const [isSaving, startSaving] = useTransition();
  const submittedFrom = useRef<HTMLElement>(null);
  const fields = useRef<HTMLFieldSetElement>(null);
  useLeaveWarning(isSaving);

  function changeWhen(change: Partial<typeof when>) {
    onDirty();
    // The message was about the time as it was.
    if (["day", "time", "until"].includes(error?.field ?? "")) setError(null);
    if (change.day) {
      setRepeat({ ...repeat, days: movedDays(repeat.days, when.day, change.day) });
    }
    setWhen({ ...when, ...change });
  }

  function save(submit: React.FormEvent) {
    submit.preventDefault();
    const typed = readTime(when.time);
    if ("error" in typed && typed.error) {
      return setError({ ok: false, field: "time", error: typed.error });
    }
    const time = "time" in typed ? typed.time : "";
    const values = { title, day: when.day, time, repeat, timeZone, byEmail };
    const refuse = (problem: ActionError) => {
      if (fields.current) setError(problem);
      // The student left the page, so the message goes where it can be seen.
      else toast.error(`Not saved: ${title || "your reminder"}. ${problem.error}`);
    };
    setError(null);
    submittedFrom.current = document.activeElement as HTMLElement | null;
    startSaving(async () => {
      try {
        const result = reminder
          ? await updateReminderAction(reminder.id, values, reminder.version)
          : await createReminderAction(values);
        if (!result.ok) return refuse(result);
        noteSaved(result.data);
        toast.success(reminder ? "Reminder saved" : "Reminder added");
        if (fields.current) onSaved(when.day);
      } catch (reason) {
        refuse({ ok: false, error: actionError(reason, UNREACHABLE) });
      }
    });
  }

  useEffect(() => {
    // A disabled field cannot take focus, so wait until saving has ended.
    if (!error || isSaving) return;
    const refused = fields.current?.querySelector<HTMLElement>("input[aria-invalid=true]");
    if (refused) refused.focus();
    // Disabling the fields took the focus from the button, or from the field where Enter was pressed.
    else if (document.activeElement === document.body) submittedFrom.current?.focus();
  }, [error, isSaving]);

  const errorOf = (field: string) => (error?.field === field ? error.error : null);
  const isPlaced = ["title", "time", "until"].includes(error?.field ?? "");
  return (
    // noValidate: the server's messages are shown instead of the browser's own popups.
    <form onSubmit={save} noValidate>
      {/* Disabled while saving, or edits made in that moment would be lost. */}
      <fieldset ref={fields} disabled={isSaving} className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-title`}>Remind me to</Label>
          <Input
            id={`${id}-title`}
            value={title}
            onChange={(change) => {
              onDirty();
              setTitle(change.target.value);
            }}
            required
            autoComplete="off"
            aria-invalid={errorOf("title") !== null}
            aria-describedby={errorOf("title") ? `${id}-title-error` : undefined}
          />
          {errorOf("title") && (
            <p id={`${id}-title-error`} className="text-sm text-status-danger">
              {errorOf("title")}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <DayField
            label="Day"
            day={when.day}
            timeZone={timeZone}
            // There always is a day, so clicking the chosen one again only closes the month.
            onChange={(day) => day !== null && changeWhen({ day })}
          />
          <TimeField
            label="Time (optional)"
            buttonLabel="Choose a time"
            text={when.time}
            error={errorOf("time")}
            disabled={isSaving}
            onChange={(time) => changeWhen({ time })}
          />
        </div>
        {when.time.trim() === "" && (
          <p className="text-sm text-muted-foreground">{allDayHint(when.day, timeZone, now)}</p>
        )}
        {timeZone !== profileZone && (
          <p className="text-sm text-muted-foreground">
            Times are in {timeZone.replaceAll("_", " ")}, where this reminder was added.
          </p>
        )}
        <RepeatFields
          id={id}
          what="reminder"
          repeat={repeat}
          startDay={when.day}
          timeZone={timeZone}
          error={errorOf("until")}
          disabled={isSaving}
          onChange={(next) => {
            onDirty();
            if (error?.field === "until") setError(null);
            setRepeat(next);
          }}
        />
        <div className="flex items-start gap-2">
          <Checkbox
            id={`${id}-email`}
            aria-describedby={`${id}-email-hint`}
            checked={byEmail}
            onCheckedChange={(checked) => {
              onDirty();
              setByEmail(checked === true);
            }}
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-email`}>Also send me an email</Label>
            <p id={`${id}-email-hint`} className="text-sm text-muted-foreground">
              It can arrive up to 30 minutes later, and you get at most 10 a day.
            </p>
          </div>
        </div>
        {error && !isPlaced && (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden />
            {error.error}
          </Alert>
        )}
        <DialogFooter>
          <Button type="submit" aria-busy={isSaving}>
            {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            {reminder ? "Save" : "Add reminder"}
          </Button>
        </DialogFooter>
      </fieldset>
    </form>
  );
}
