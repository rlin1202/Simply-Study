"use client";

import { XIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import type { DueForm } from "@/lib/tasks/deadline";
import { readTime } from "@/lib/tasks/time-text";

import { DayField } from "./day-field";
import { TimeField } from "./time-field";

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
  /** While saving. */
  disabled: boolean;
  timeRef: React.Ref<HTMLInputElement>;
  onChange: (value: DueForm) => void;
}) {
  const typedTime = readTime(value.time);
  // The form finds the problem when it saves. It is gone as soon as the time can be read.
  const timeProblem = isTimeRefused && "error" in typedTime ? typedTime.error : null;
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <DayField
        label="Due date"
        day={value.day}
        timeZone={timeZone}
        triggerRef={trigger}
        // Clicking the chosen day again clears it.
        onChange={(day) => onChange(day === null ? { day, time: "" } : { ...value, day })}
      />
      {value.day !== null && (
        <TimeField
          label="Time (optional)"
          buttonLabel="Choose a time"
          text={value.time}
          error={timeProblem}
          disabled={disabled}
          inputRef={timeRef}
          onChange={(time) => onChange({ ...value, time })}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove due date"
            onClick={() => {
              onChange({ day: null, time: "" });
              // This button goes away, and the keyboard focus would be lost with it.
              trigger.current?.focus();
            }}
          >
            <XIcon aria-hidden />
          </Button>
        </TimeField>
      )}
    </div>
  );
}
