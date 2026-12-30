"use client";

import { ClockIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import { TimeColumns } from "./time-columns";

/**
 * A time to type or to choose from columns. The text is the only copy of the time, so the two can't
 * disagree. Put it in a row that wraps: the message and the columns take a line of their own.
 */
export function TimeField({
  label,
  buttonLabel,
  text,
  error,
  disabled,
  inputRef,
  children,
  onChange,
}: {
  label: string;
  /** For the button that opens the columns. */
  buttonLabel: string;
  text: string;
  error: string | null;
  /** While saving. The columns are not form fields, so the disabled fieldset doesn't stop them. */
  disabled: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
  /** More buttons beside the field. */
  children?: React.ReactNode;
  onChange: (text: string) => void;
}) {
  const id = useId();
  const [isChoosing, setIsChoosing] = useState(false);

  return (
    <>
      <div className="flex items-end gap-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-time`}>{label}</Label>
          <Input
            ref={inputRef}
            id={`${id}-time`}
            value={text}
            onChange={(event) => onChange(event.target.value)}
            onBlur={() => {
              // Shows how the time was read, such as "9:30 PM" for 21:30.
              const typed = readTime(text);
              if (!("time" in typed)) return;
              const read = partsToText(toParts(typed.time));
              if (read !== text) onChange(read);
            }}
            placeholder="11:59 PM"
            maxLength={20}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-time-error` : undefined}
            className="w-32 tabular-nums"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={buttonLabel}
          aria-expanded={isChoosing}
          aria-controls={isChoosing ? `${id}-columns` : undefined}
          onClick={() => setIsChoosing(!isChoosing)}
        >
          <ClockIcon aria-hidden />
        </Button>
        {children}
      </div>
      {error && (
        // An alert, because after pressing Enter the field already has the focus.
        <p id={`${id}-time-error`} role="alert" className="basis-full text-sm text-status-danger">
          {error}
        </p>
      )}
      {isChoosing && (
        <TimeColumns id={`${id}-columns`} text={text} disabled={disabled} onChange={onChange} />
      )}
    </>
  );
}
