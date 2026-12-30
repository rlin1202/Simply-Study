"use client";

import { CalendarIcon } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { monthDialog } from "@/components/ui/styles";
import { formatDate } from "@/lib/calendar/agenda";
import { useNow } from "@/lib/hooks/use-now";
import { dayIn } from "@/lib/journal/day";

import { focusDay, fromPickerDate, toPickerDate } from "./picker-date";

/** Below this height the month fits neither above nor below its button, wherever that is. */
const MIN_HEIGHT_FOR_POPOVER = 660;

/** A button that shows the chosen day and opens a month to choose another. */
export function DayField({
  label,
  day,
  timeZone,
  triggerRef,
  errorId,
  onChange,
}: {
  label: string;
  day: string | null;
  timeZone: string;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  /** The id of the message about this field, if there is one. */
  errorId?: string;
  /** Gets null when the chosen day is clicked again. */
  onChange: (day: string | null) => void;
}) {
  const id = useId();
  const [opened, setOpened] = useState<"popover" | "dialog" | null>(null);
  const ownRef = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? ownRef;
  const now = useNow();
  // "Today" in the saved timezone, which can be another day than the device's.
  const today = now === null ? undefined : toPickerDate(dayIn(timeZone, new Date(now)));
  const selected = day === null ? undefined : toPickerDate(day);
  const text =
    day && formatDate(day, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

  const month = (
    <Calendar
      mode="single"
      today={today}
      selected={selected}
      defaultMonth={selected}
      onSelect={(date) => {
        onChange(date ? fromPickerDate(date) : null);
        setOpened(null);
      }}
    />
  );

  return (
    // Wide enough for the longest date, so on a phone the time goes to the next line.
    <div className="flex min-w-48 flex-1 flex-col gap-2">
      <Label id={`${id}-day`}>{label}</Label>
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
            aria-describedby={errorId}
          >
            <CalendarIcon aria-hidden />
            {text ?? "Choose a day"}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          collisionPadding={16}
          className="max-md:p-2"
          aria-labelledby={`${id}-day`}
          onOpenAutoFocus={focusDay}
        >
          {month}
        </PopoverContent>
      </Popover>
      <Dialog open={opened === "dialog"} onOpenChange={(isOpen) => !isOpen && setOpened(null)}>
        <DialogContent
          className={monthDialog}
          onOpenAutoFocus={focusDay}
          // The button belongs to the popover, so the dialog doesn't know where to return to.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>Choose a day.</DialogDescription>
          </DialogHeader>
          {month}
        </DialogContent>
      </Dialog>
    </div>
  );
}
