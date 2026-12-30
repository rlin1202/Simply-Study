import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { focusRing } from "@/components/ui/styles";
import {
  isWeekly,
  REPEAT_KINDS,
  WEEKDAY_CODES,
  weekdayCodeOf,
  type Repeat,
  type RepeatKind,
} from "@/lib/calendar/repeat";

import { DayField } from "../tasks/day-field";

const KIND_LABELS: Record<RepeatKind, string> = {
  none: "Never",
  daily: "Every day",
  weekly: "Every week",
  biweekly: "Every two weeks",
  monthly: "Every month",
};

const WEEKDAY_NAMES = {
  SU: "Sunday",
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
};

/** How often an event or a reminder repeats, on which weekdays, and until when. */
export function RepeatFields({
  id,
  what = "event",
  repeat,
  startDay,
  timeZone,
  error,
  disabled,
  onChange,
}: {
  id: string;
  what?: "event" | "reminder";
  repeat: Repeat;
  startDay: string;
  timeZone: string;
  /** About the last day. */
  error: string | null;
  disabled: boolean;
  onChange: (repeat: Repeat) => void;
}) {
  const startCode = weekdayCodeOf(startDay);
  const dayOfMonth = Number(startDay.slice(-2));
  const errorId = `${id}-until-error`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-repeat`}>Repeats</Label>
        <Select
          value={repeat.kind}
          disabled={disabled}
          onValueChange={(kind) => onChange({ ...repeat, kind: kind as RepeatKind })}
        >
          <SelectTrigger id={`${id}-repeat`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {REPEAT_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {repeat.kind === "monthly" && dayOfMonth > 28 && (
          <p className="text-sm text-muted-foreground">
            Months without a day {dayOfMonth} are left out.
          </p>
        )}
      </div>
      {isWeekly(repeat.kind) && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium">On these days</legend>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_CODES.map((code) => {
              const isStart = code === startCode;
              const isOn = isStart || repeat.days.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={isOn}
                  // It stays reachable, so that a screen reader can say why it can't be turned off.
                  aria-disabled={isStart}
                  // Starts with what is visible, so that voice control finds it by that.
                  aria-label={`${WEEKDAY_NAMES[code].slice(0, 2)}, ${WEEKDAY_NAMES[code]}${isStart ? `, the ${what} starts on this day` : ""}`}
                  onClick={() => {
                    if (isStart) return;
                    const others = repeat.days.filter((day) => day !== code);
                    onChange({ ...repeat, days: isOn ? others : [...others, code] });
                  }}
                  className={`${focusRing} min-h-9 rounded-md border border-input text-sm hover:bg-accent hover:text-accent-foreground aria-pressed:bg-primary aria-pressed:font-bold aria-pressed:text-primary-foreground forced-colors:aria-pressed:border-4 touch:min-h-11`}
                >
                  {WEEKDAY_NAMES[code].slice(0, 2)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {repeat.kind !== "none" && (
        <div className="flex flex-col gap-2">
          <DayField
            label="Last day (optional)"
            day={repeat.until || null}
            timeZone={timeZone}
            errorId={error ? errorId : undefined}
            onChange={(day) => onChange({ ...repeat, until: day ?? "" })}
          />
          {error && (
            <p id={errorId} role="alert" className="text-sm text-status-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
