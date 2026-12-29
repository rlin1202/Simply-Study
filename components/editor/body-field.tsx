"use client";

import { cn } from "cn";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";

/** The writing area. It has no border on its own page, but keeps its label and focus ring. */
export function BodyField({
  id,
  label,
  value,
  onChange,
  isBoxed = false,
  ref,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Adds a border, for a text that shares the page with other panels. */
  isBoxed?: boolean;
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  const isLoaded = useIsLoaded();
  return (
    <div className="flex flex-1 flex-col gap-2">
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
      </Label>
      <Textarea
        ref={ref}
        id={id}
        value={value}
        readOnly={!isLoaded}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-h-80 flex-1 resize-none text-base leading-6 touch:text-base",
          !isBoxed && "-mx-2 w-[calc(100%+1rem)] border-0 px-2",
        )}
      />
    </div>
  );
}
