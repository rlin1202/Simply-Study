"use client";

import { CalendarIcon, ClockIcon, XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate } from "@/lib/calendar/agenda";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";
import type { DueForm } from "@/lib/tasks/deadline";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import { TimeColumns } from "./time-columns";

/** Below this height the month fits neither above nor below its button, wherever that is. */
const MIN_HEIGHT_FOR_POPOVER = 660;

/** Focuses the day that Tab leads to: the chosen one or today. Otherwise the button for the
 * previous month gets the focus, and the arrow keys do nothing. */
function focusDay(event: Event) {
  const content = event.currentTarget as HTMLElement;
  const day = content.querySelector<HTMLElement>('[role="grid"] button[tabindex="0"]');
  if (!day) return;
  event.preventDefault();
  day.focus();
}

/*
 * The calendar component works with dates at midnight in the browser's timezone. These two only
 * carry a day in and out of it. `new Date("2027-01-15")` would mean midnight in UTC, which is
 * still the 14th in New York.
 */
function toPickerDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

const fromPickerDate = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");

export function DueField({
  value,
  timeZone,
  isTimeRefused,
  disabled,
  timeRef,
  onChange,
}: {
  value: DueForm;
  timeZone: string;
  isTimeRefused: boolean;
  /** While saving. The columns are not form fields, so the disabled fieldset doesn't stop them. */
  disabled: boolean;
  timeRef: React.Ref<HTMLInputElement>;
  onChange: (value: DueForm) => void;
}) {
  const id = useId();
  const [opened, setOpened] = useState<"popover" | "dialog" | null>(null);
  const [isChoosingTime, setIsChoosingTime] = useState(false);
  const typedTime = readTime(value.time);
  // The form finds the problem when it saves. It is gone as soon as the time can be read.
  const timeProblem = isTimeRefused && "error" in typedTime ? typedTime.error : null;
  const trigger = useRef<HTMLButtonElement>(null);
  const now = useNow();
  // "Today" in the saved timezone, which can be another day than the device's.
  const today = now === null ? undefined : toPickerDate(dayIn(timeZone, new Date(now)));
  const selected = value.day === null ? undefined : toPickerDate(value.day);
  const label =
    value.day &&
    formatDate(value.day, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  const month = (
    <Calendar
      mode="single"
      today={today}
      selected={selected}
      defaultMonth={selected}
      onSelect={(date) => {
        // Clicking the chosen day again clears it.
        onChange(date ? { ...value, day: fromPickerDate(date) } : { day: null, time: "" });
        setOpened(null);
      }}
    />
  );

  return (
    <div className="flex flex-wrap items-end gap-3">
      {/* Wide enough for the longest date, so on a phone the time goes to the next line. */}
      <div className="flex min-w-48 flex-1 flex-col gap-2">
        <Label id={`${id}-day`}>Due date</Label>
        <Popover
          open={opened === "popover"}
          onOpenChange={(isOpen) => {
            if (!isOpen) setOpened(null);
            else setOpened(window.innerHeight < MIN_HEIGHT_FOR_POPOVER ? "dialog" : "popover");
          }}
        >
          <PopoverTrigger asChild>
            <Button
              ref={trigger}
              id={`${id}-day-button`}
              variant="outline"
              className="justify-start px-3 font-normal tabular-nums"
              // Reads as "Due date, Fri, Jan 15, 2027".
              aria-labelledby={`${id}-day ${id}-day-button`}
            >
              <CalendarIcon aria-hidden />
              {label ?? "Choose a day"}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            aria-labelledby={`${id}-day`}
            onOpenAutoFocus={focusDay}
          >
            {month}
          </PopoverContent>
        </Popover>
        <Dialog open={opened === "dialog"} onOpenChange={(isOpen) => !isOpen && setOpened(null)}>
          <DialogContent
            className="w-fit"
            onOpenAutoFocus={focusDay}
            // The button belongs to the popover, so the dialog doesn't know where to return to.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>Due date</DialogTitle>
              <DialogDescription>Choose a day.</DialogDescription>
            </DialogHeader>
            {month}
          </DialogContent>
        </Dialog>
      </div>
      {value.day !== null && (
        <div className="flex items-end gap-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-time`}>Time (optional)</Label>
            <Input
              ref={timeRef}
              id={`${id}-time`}
              value={value.time}
              onChange={(event) => onChange({ ...value, time: event.target.value })}
              onBlur={() => {
                // Shows how the time was read, such as "9:30 PM" for 21:30.
                if (!("time" in typedTime)) return;
                const text = partsToText(toParts(typedTime.time));
                if (text !== value.time) onChange({ ...value, time: text });
              }}
              placeholder="11:59 PM"
              maxLength={20}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={timeProblem !== null}
              aria-describedby={timeProblem ? `${id}-time-error` : undefined}
              className="w-32 tabular-nums"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Choose a time"
            aria-expanded={isChoosingTime}
            aria-controls={isChoosingTime ? `${id}-columns` : undefined}
            onClick={() => setIsChoosingTime(!isChoosingTime)}
          >
            <ClockIcon aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove due date"
            onClick={() => {
              onChange({ day: null, time: "" });
              setIsChoosingTime(false);
              // This button goes away, and the keyboard focus would be lost with it.
              trigger.current?.focus();
            }}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
      )}
      {value.day !== null && timeProblem && (
        // An alert, because after pressing Enter the field already has the focus.
        <p id={`${id}-time-error`} role="alert" className="basis-full text-sm text-status-danger">
          {timeProblem}
        </p>
      )}
      {value.day !== null && isChoosingTime && (
        <TimeColumns
          id={`${id}-columns`}
          text={value.time}
          disabled={disabled}
          onChange={(time) => onChange({ ...value, time })}
        />
      )}
    </div>
  );
}
