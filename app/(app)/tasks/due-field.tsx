"use client";

import { CalendarIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fromLocalDay, toLocalDay, type DueForm } from "@/lib/tasks/deadline";

export function DueField({
  value,
  onChange,
}: {
  value: DueForm;
  onChange: (value: DueForm) => void;
}) {
  const id = useId();
  const [isOpen, setIsOpen] = useState(false);
  const selected = value.day === null ? undefined : fromLocalDay(value.day);
  const label = selected?.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Label id={`${id}-day`}>Due date</Label>
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Button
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
          <PopoverContent align="start" aria-labelledby={`${id}-day`}>
            <Calendar
              mode="single"
              autoFocus
              selected={selected}
              defaultMonth={selected}
              onSelect={(date) => {
                // Clicking the chosen day again clears it.
                onChange(date ? { ...value, day: toLocalDay(date) } : { day: null, time: "" });
                setIsOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      {value.day !== null && (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-time`}>Time (optional)</Label>
            <Input
              id={`${id}-time`}
              type="time"
              value={value.time}
              onChange={(event) => onChange({ ...value, time: event.target.value })}
              className="w-36 tabular-nums"
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove due date"
            onClick={() => onChange({ day: null, time: "" })}
          >
            <XIcon aria-hidden />
          </Button>
        </>
      )}
    </div>
  );
}
