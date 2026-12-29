"use client";

import { cn } from "cn";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useIsLoaded } from "@/lib/hooks/use-is-loaded";

/** The writing area: a labelled field with a border, or the open space on a page of paper. */
export function BodyField({
  id,
  value,
  onChange,
  isOnPaper = false,
  ref,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  /** Inside a DocumentPage, whose paper is the border and shows the focus. */
  isOnPaper?: boolean;
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  const isLoaded = useIsLoaded();
  return (
    <div className="flex flex-1 flex-col gap-2">
      <Label htmlFor={id} className={isOnPaper ? "sr-only" : "text-muted-foreground"}>
        Text
      </Label>
      <Textarea
        ref={ref}
        id={id}
        data-on-paper={isOnPaper ? "" : undefined}
        placeholder={isOnPaper ? "Start writing" : undefined}
        value={value}
        readOnly={!isLoaded}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "min-h-80 flex-1 resize-none text-base touch:text-base",
          isOnPaper
            ? "rounded-none border-0 bg-transparent p-0 leading-7 focus-visible:outline-hidden"
            : "leading-6",
        )}
      />
    </div>
  );
}
