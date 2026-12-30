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
import { newEventWhen, toTiming, toWhen } from "@/lib/calendar/event-time";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { movedDays, NO_REPEAT } from "@/lib/calendar/repeat";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import { dayIn } from "@/lib/journal/day";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import { RepeatFields } from "../calendar/repeat-fields";
import type { ActionError } from "../tasks/actions";
import { DayField } from "../tasks/day-field";
import { TimeField } from "../tasks/time-field";
import { createReminderAction, updateReminderAction } from "./actions";

const UNREACHABLE = "Couldn't save. Check your connection and try again. Your text is still here.";

/** The day and the time in the form at first: as saved, or the next full hour. */
function firstWhen(reminder: Reminder | null, timeZone: string) {
  if (reminder) {
    const { startsAt, timezone } = reminder;
    const { startDay, startTime } = toWhen(
      { isAllDay: false, startDate: null, endDate: null, startsAt, endsAt: startsAt, timezone },
      timeZone,
    );
    return { day: startDay, time: startTime };
  }
  const now = new Date();
  const today = dayIn(timeZone, now);
  const when = newEventWhen(today, now, timeZone);
  const result = toTiming(when, timeZone);
  if (result.ok && result.timing.startsAt! > now) return { day: today, time: when.startTime };
  // After 11 PM there is no full hour left today.
  return { day: toDate(toDayNumber(today) + 1), time: "09:00" };
}

export function ReminderForm({
  reminder,
  timeZone: profileZone,
  onDirty,
  onSaved,
}: {
  reminder: Reminder | null;
  timeZone: string;
  onDirty: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  // It repeats on the clock and the weekdays of its own zone, so the form shows those. The profile
  // can have moved to another zone since.
  const timeZone = reminder?.timezone ?? profileZone;
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [when, setWhen] = useState(() => {
    const { day, time } = firstWhen(reminder, timeZone);
    return { day, time: partsToText(toParts(time)) };
  });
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
    if (error?.field === "time" || error?.field === "until") setError(null);
    if (change.day) {
      setRepeat({ ...repeat, days: movedDays(repeat.days, when.day, change.day) });
    }
    setWhen({ ...when, ...change });
  }

  function save(submit: React.FormEvent) {
    submit.preventDefault();
    const typed = readTime(when.time);
    if (!("time" in typed)) {
      return setError({ ok: false, field: "time", error: typed.error ?? "Enter a time." });
    }
    const values = { title, day: when.day, time: typed.time, repeat, timeZone, byEmail };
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
        toast.success(reminder ? "Reminder saved" : "Reminder added");
        onSaved();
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
            label="Time"
            buttonLabel="Choose a time"
            text={when.time}
            error={errorOf("time")}
            disabled={isSaving}
            onChange={(time) => changeWhen({ time })}
          />
        </div>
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
