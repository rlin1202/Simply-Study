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
import { Textarea } from "@/components/ui/textarea";
import type { OwnEvent } from "@/db/queries/own-events";
import { actionError } from "@/lib/action-error";
import { endDayFor, movedEnd, newEventWhen, toTiming, toWhen, type EventWhen } from "@/lib/calendar/event-time";
import { movedDays, NO_REPEAT } from "@/lib/calendar/repeat";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import { dayIn } from "@/lib/journal/day";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import type { ActionError } from "../tasks/actions";
import { DayField } from "../tasks/day-field";
import { TimeField } from "../tasks/time-field";
import { createEventAction, updateEventAction } from "./actions";
import { UNREACHABLE } from "./day-agenda";
import { RepeatFields } from "./repeat-fields";

const toText = (time: string) => partsToText(toParts(time));

/** "21:30", or null while the text can't be read. */
function readTimeOrNull(text: string): string | null {
  const typed = readTime(text);
  return "time" in typed ? typed.time : null;
}

/** What is wrong with a time that must be there. Null if it can be read. */
function timeProblem(text: string): string | null {
  const typed = readTime(text);
  return "time" in typed ? null : (typed.error ?? "Enter a time, or choose “All day”.");
}

/** The day on which the calendar shows the event. The form can be in the zone of a series instead. */
function startDayIn(profileZone: string, when: EventWhen, timeZone: string): string {
  const result = toTiming(when, timeZone);
  const startsAt = result.ok ? result.timing.startsAt : null;
  return startsAt ? dayIn(profileZone, startsAt) : when.startDay;
}

export function EventForm({
  event,
  occurrence = null,
  day,
  timeZone: profileZone,
  onDirty,
  onSaved,
  titleRef,
}: {
  event: OwnEvent | null;
  /** The date of a series that `event` is, or null for a whole one. */
  occurrence?: string | null;
  /** The day for a new event. */
  day: string;
  timeZone: string;
  onDirty: () => void;
  onSaved: (day: string) => void;
  titleRef?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  // A series repeats on the clock and the weekdays of its own zone, so its form shows those. The
  // profile can have moved to another zone since.
  const isPartOfSeries = event !== null && event.repeat?.kind !== "none";
  const timeZone = (isPartOfSeries && event.timing.timezone) || profileZone;
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [url, setUrl] = useState(event?.url ?? "");
  const [when, setWhen] = useState(() => {
    const fresh = newEventWhen(event?.timing.startDate ?? day, new Date(), timeZone);
    const saved = event && toWhen(event.timing, timeZone);
    // An all-day event has no times, so these are ready for when "All day" is unticked.
    const start = saved?.startTime || fresh.startTime;
    const end = saved?.endTime || fresh.endTime;
    return { ...(saved ?? fresh), startTime: toText(start), endTime: toText(end) };
  });
  const [repeat, setRepeat] = useState(event ? event.repeat : NO_REPEAT);
  // The last start that could be read. The end moves along with it, so the event keeps its length
  // also while a time is half typed.
  const lastStart = useRef({
    startDay: when.startDay,
    startTime: readTimeOrNull(when.startTime) ?? "00:00",
  });
  const [error, setError] = useState<ActionError | null>(null);
  const [isSaving, startSaving] = useTransition();
  const submittedFrom = useRef<HTMLElement>(null);
  const fields = useRef<HTMLFieldSetElement>(null);
  useLeaveWarning(isSaving);

  /** Wraps a state setter so that using it also marks the form as changed. */
  function edit<T>(set: (value: T) => void) {
    return (value: T) => {
      onDirty();
      set(value);
    };
  }

  function changeWhen(change: Partial<typeof when>) {
    onDirty();
    // The message was about the times as they were.
    if (error?.field === "start" || error?.field === "end") setError(null);
    const next = { ...when, ...change };
    if (repeat && next.startDay !== when.startDay) {
      setRepeat({ ...repeat, days: movedDays(repeat.days, when.startDay, next.startDay) });
    }
    const startTime = readTimeOrNull(next.startTime);
    if (startTime !== null) {
      const start = { startDay: next.startDay, startTime };
      const endTime = readTimeOrNull(next.endTime);
      const movesEnd = "startDay" in change || "startTime" in change;
      if (movesEnd && endTime !== null) {
        const end = movedEnd(lastStart.current, start, { endDay: next.endDay, endTime });
        next.endDay = end.endDay;
        next.endTime = toText(end.endTime);
      }
      lastStart.current = start;
      if ("isAllDay" in change && endTime !== null) {
        next.endDay = endDayFor({ ...next, startTime, endTime });
      }
    }
    setWhen(next);
  }

  function save(submit: React.FormEvent) {
    submit.preventDefault();
    if (!when.isAllDay) {
      for (const field of ["start", "end"] as const) {
        const problem = timeProblem(when[`${field}Time`]);
        if (problem) return setError({ ok: false, field, error: problem });
      }
    }
    const values = {
      title,
      description,
      url,
      timeZone,
      ...when,
      startTime: readTimeOrNull(when.startTime) ?? "",
      endTime: readTimeOrNull(when.endTime) ?? "",
      ...(repeat && { repeat }),
    };
    const refuse = (problem: ActionError) => {
      if (fields.current) setError(problem);
      // The student left the page, so the message goes where it can be seen.
      else toast.error(`Not saved: ${title || "your event"}. ${problem.error}`);
    };
    setError(null);
    submittedFrom.current = document.activeElement as HTMLElement | null;
    startSaving(async () => {
      try {
        const result = event
          ? await updateEventAction(event.id, values, event.version, occurrence)
          : await createEventAction(values);
        if (result.ok) {
          toast.success(event ? "Event saved" : "Event added");
          // The first date of a series can be months away from the day the student looks at.
          if (fields.current) onSaved(event?.repeat && isPartOfSeries ? day : startDayIn(profileZone, values, timeZone));
        } else {
          refuse(result);
        }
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
  const textError = (field: string) =>
    errorOf(field) && (
      <p id={`${id}-${field}-error`} className="text-sm text-status-danger">
        {errorOf(field)}
      </p>
    );
  const invalid = (field: string) => ({
    "aria-invalid": errorOf(field) !== null,
    "aria-describedby": errorOf(field) ? `${id}-${field}-error` : undefined,
  });

  const row = (field: "start" | "end", label: string) => {
    const [dayKey, timeKey] = [`${field}Day`, `${field}Time`] as const;
    const problem = errorOf(field);
    const errorId = `${id}-${field}-day-error`;
    return (
      <div className="flex flex-wrap items-end gap-3">
        <DayField
          label={when.isAllDay ? `${label} on` : label}
          day={when[dayKey]}
          timeZone={timeZone}
          errorId={when.isAllDay && problem ? errorId : undefined}
          // An event always has a day, so clicking the chosen one again only closes the month.
          onChange={(day) => day !== null && changeWhen({ [dayKey]: day })}
        />
        {when.isAllDay ? (
          problem && (
            <p id={errorId} role="alert" className="basis-full text-sm text-status-danger">
              {problem}
            </p>
          )
        ) : (
          <TimeField
            label={`${field === "start" ? "Start" : "End"} time`}
            buttonLabel={`Choose the ${field} time`}
            text={when[timeKey]}
            error={problem}
            disabled={isSaving}
            onChange={(text) => changeWhen({ [timeKey]: text })}
          />
        )}
      </div>
    );
  };

  const isPlaced = ["title", "url", "start", "end", "until"].includes(error?.field ?? "");
  return (
    // noValidate: the server's messages are shown instead of the browser's own popups.
    <form onSubmit={save} noValidate>
      {/* Disabled while saving, or edits made in that moment would be lost. */}
      <fieldset ref={fields} disabled={isSaving} className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-title`}>Title</Label>
          <Input
            ref={titleRef}
            id={`${id}-title`}
            value={title}
            onChange={(change) => edit(setTitle)(change.target.value)}
            required
            autoComplete="off"
            {...invalid("title")}
          />
          {textError("title")}
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-all-day`}
            checked={when.isAllDay}
            onCheckedChange={(checked) => changeWhen({ isAllDay: checked === true })}
          />
          <Label htmlFor={`${id}-all-day`}>All day</Label>
        </div>
        {row("start", "Starts")}
        {row("end", "Ends")}
        {timeZone !== profileZone && (
          <p className="text-sm text-muted-foreground">
            Times are in {timeZone.replaceAll("_", " ")}, where this event was added.
          </p>
        )}
        {repeat && (
          <RepeatFields
            id={id}
            repeat={repeat}
            startDay={when.startDay}
            timeZone={timeZone}
            error={errorOf("until")}
            disabled={isSaving}
            onChange={(next) => {
              if (error?.field === "until") setError(null);
              edit(setRepeat)(next);
            }}
          />
        )}
        {event !== null && event.changedDates > 0 && (
          <p className="text-sm text-muted-foreground">
            {event.changedDates === 1
              ? "1 date was changed or deleted on its own."
              : `${event.changedDates} dates were changed or deleted on their own.`}{" "}
            New times or other days can undo that.
          </p>
        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Textarea
            id={`${id}-description`}
            value={description}
            onChange={(change) => edit(setDescription)(change.target.value)}
            className="max-h-60"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-url`}>Link</Label>
          <Input
            id={`${id}-url`}
            inputMode="url"
            value={url}
            onChange={(change) => edit(setUrl)(change.target.value)}
            placeholder="https://"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            {...invalid("url")}
          />
          {textError("url")}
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
            {event ? "Save" : "Add event"}
          </Button>
        </DialogFooter>
      </fieldset>
    </form>
  );
}
