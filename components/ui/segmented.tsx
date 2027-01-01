import { cn } from "cn";

import { focusRing } from "./styles";

/** A row of buttons of which one is chosen. For a choice that changes what shows below it. */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Read out for the group. */
  label: string;
  options: { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex gap-1 rounded-lg border border-border bg-card p-1", className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            focusRing,
            "min-h-11 flex-1 rounded-md px-2 text-sm text-muted-foreground aria-pressed:bg-accent aria-pressed:font-bold aria-pressed:text-accent-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
