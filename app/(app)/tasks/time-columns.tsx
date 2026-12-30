"use client";

import { useEffect, useRef } from "react";

import { ScrollColumn } from "@/components/ui/scroll-column";
import { partsToText, readTime, toParts, type TimeParts } from "@/lib/tasks/time-text";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
const PERIODS = ["AM", "PM"] as const;

const HOUR_ROWS = HOURS.map(String);
const MINUTE_ROWS = MINUTES.map((minute) => String(minute).padStart(2, "0"));

/** Where the columns start without a time. It is not chosen until something is touched. */
const START = "09:00";

/** Hour, minute, and AM or PM. They read the text of the time field and write to it. */
export function TimeColumns({
  id,
  text,
  disabled,
  onChange,
}: {
  id: string;
  text: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const typed = readTime(text);
  const isChosen = "time" in typed;
  // After typing 9:30, tapping PM is enough.
  const parts = toParts(isChosen ? typed.time : (typed.morning ?? START));
  const choose = (part: Partial<TimeParts>) => onChange(partsToText({ ...parts, ...part }));

  // On a phone they open below the edge of the dialog.
  useEffect(() => {
    // Keep the braces: Chrome returns a promise here, and React would call it as the cleanup
    // function when the columns close.
    container.current?.scrollIntoView({ block: "nearest" });
  }, []);

  return (
    <div
      ref={container}
      id={id}
      role="group"
      aria-label="Choose a time"
      className="flex basis-full scroll-my-4 gap-1 rounded-md border border-input bg-background p-1 in-disabled:opacity-50"
    >
      <ScrollColumn
        label="Hour"
        rows={HOUR_ROWS}
        index={HOURS.indexOf(parts.hour)}
        isChosen={isChosen}
        disabled={disabled}
        onChoose={(i) => choose({ hour: HOURS[i] })}
      />
      <ScrollColumn
        label="Minute"
        rows={MINUTE_ROWS}
        index={parts.minute}
        isChosen={isChosen}
        disabled={disabled}
        onChoose={(i) => choose({ minute: MINUTES[i] })}
      />
      <ScrollColumn
        label="AM or PM"
        rows={[...PERIODS]}
        index={PERIODS.indexOf(parts.period)}
        isChosen={isChosen}
        disabled={disabled}
        onChoose={(i) => choose({ period: PERIODS[i] })}
      />
    </div>
  );
}
