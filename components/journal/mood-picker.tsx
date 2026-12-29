import { useId, useRef } from "react";

import { Button } from "@/components/ui/button";
import { MOOD_LABELS, moodText } from "@/lib/journal/draft";

import { MoodFace } from "./mood-face";

/** Five faces. They are radio buttons, so the arrow keys work without any code. */
export function MoodPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const name = useId();
  const first = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1 text-sm font-medium text-muted-foreground">Mood (optional)</legend>
      <div className="-ml-1.5 flex">
        {MOOD_LABELS.map((label, i) => (
          <label
            key={label}
            title={label}
            className="relative flex size-10 cursor-pointer items-center justify-center rounded-md hover:bg-journal-soft has-checked:bg-journal-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring touch:size-11 forced-colors:has-checked:border-2"
          >
            <input
              ref={i === 0 ? first : undefined}
              type="radio"
              name={name}
              aria-label={label}
              checked={value === i + 1}
              onChange={() => onChange(i + 1)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <MoodFace level={i + 1} isChosen={value === i + 1} className="size-8" />
          </label>
        ))}
      </div>
      <div className="flex min-h-9 items-center gap-2 touch:min-h-11">
        <p className="text-sm font-bold">{moodText(value)}</p>
        {value !== null && (
          <Button
            type="button"
            variant="ghost"
            className="px-2 text-muted-foreground"
            onClick={() => {
              onChange(null);
              // This button goes away, and the keyboard would start again at the top of the page.
              first.current?.focus();
            }}
          >
            Clear<span className="sr-only"> mood</span>
          </Button>
        )}
      </div>
    </fieldset>
  );
}
