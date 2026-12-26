"use client";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/** The writing area. It has no border by design, but keeps its label and focus ring. */
export function BodyField({
  id,
  label,
  value,
  onChange,
  ref,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  ref?: React.Ref<HTMLTextAreaElement>;
}) {
  return (
    <div className="flex flex-1 flex-col gap-2">
      <Label htmlFor={id} className="text-muted-foreground">
        {label}
      </Label>
      <Textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-80 -mx-2 w-[calc(100%+1rem)] flex-1 resize-none border-0 px-2 text-base leading-6 md:text-base"
      />
    </div>
  );
}
