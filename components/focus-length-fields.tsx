import { useId, useState } from "react";
import { flushSync } from "react-dom";

import { FieldError } from "@/components/field-error";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FocusLengths } from "@/lib/focus/lengths";
import { isValidMinutes, MINUTE_RANGES, PHASES_PER_ROUND } from "@/lib/focus/limits";

type Field = keyof typeof MINUTE_RANGES;
const LABELS: Record<Field, string> = { work: "Work", break: "Break", longBreak: "Long break" };
/** What the long break starts with when it is turned on. */
const USUAL_LONG_BREAK = 15;

const toTexts = (lengths: FocusLengths): Record<Field, string> => ({
  work: String(lengths.plannedWorkMinutes),
  break: String(lengths.plannedBreakMinutes),
  longBreak: String(lengths.plannedLongBreakMinutes ?? USUAL_LONG_BREAK),
});

/** The state of the fields below. `read` is for the moment when the form is sent. */
export function useLengthFields(initial: FocusLengths) {
  const id = useId();
  // Kept as text, so a field can be empty while someone is typing.
  const [texts, setTexts] = useState(toTexts(initial));
  const [hasLong, setHasLong] = useState(initial.plannedLongBreakMinutes !== null);
  const [showErrors, setShowErrors] = useState(false);

  const fields: Field[] = hasLong ? ["work", "break", "longBreak"] : ["work", "break"];
  // An empty field would become 0, which is outside every range.
  const isValid = (field: Field) => isValidMinutes(Number(texts[field]), field);

  /** The lengths, or null after moving the focus to the first wrong field. */
  function read(): FocusLengths | null {
    const wrong = fields.find((field) => !isValid(field));
    if (wrong) {
      // FieldError has to see where the focus was before it moves.
      flushSync(() => setShowErrors(true));
      document.getElementById(`${id}-${wrong}`)?.focus();
      return null;
    }
    return {
      plannedWorkMinutes: Number(texts.work),
      plannedBreakMinutes: Number(texts.break),
      plannedLongBreakMinutes: hasLong ? Number(texts.longBreak) : null,
    };
  }

  /** The errors go until the next try, or one would be read out at every digit. */
  function change(field: Field, text: string) {
    setTexts({ ...texts, [field]: text });
    setShowErrors(false);
  }

  function fill(lengths: FocusLengths) {
    setTexts(toTexts(lengths));
    setHasLong(lengths.plannedLongBreakMinutes !== null);
  }

  return { id, texts, hasLong, setHasLong, fields, isValid, showErrors, change, read, fill };
}

export function FocusLengthFields({
  state,
  isSaving = false,
}: {
  state: ReturnType<typeof useLengthFields>;
  /** Nothing can be changed then. */
  isSaving?: boolean;
}) {
  const { id, texts, hasLong, setHasLong, fields, isValid, showErrors, change } = state;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3">
        {fields.map((field) => {
          const { min, max } = MINUTE_RANGES[field];
          const fieldId = `${id}-${field}`;
          const isWrong = showErrors && !isValid(field);
          return (
            <div key={field} className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Label htmlFor={fieldId}>
                <span>
                  {LABELS[field]}
                  <span className="sr-only"> minutes</span>
                </span>
              </Label>
              <Input
                id={fieldId}
                type="number"
                inputMode="numeric"
                min={min}
                max={max}
                step={1}
                value={texts[field]}
                readOnly={isSaving}
                onChange={(event) => change(field, event.target.value)}
                aria-invalid={isWrong}
                aria-describedby={isWrong ? `${fieldId}-error` : `${fieldId}-help`}
                className="tabular-nums"
              />
              {isWrong ? (
                <FieldError inputId={fieldId}>{`Enter a whole number from ${min} to ${max}.`}</FieldError>
              ) : (
                <p id={`${fieldId}-help`} className="text-xs font-medium text-muted-foreground">
                  {min} to {max} min
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <Checkbox
          id={`${id}-has-long`}
          checked={hasLong}
          disabled={isSaving}
          onCheckedChange={(checked) => setHasLong(checked === true)}
        />
        <Label htmlFor={`${id}-has-long`}>Long break after every {PHASES_PER_ROUND}th work phase</Label>
      </div>
    </div>
  );
}
