import { cn } from "cn";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Radix does not allow an empty value. */
const NONE = "none";

/** Picks the task or the note of a session, or none. */
export function LinkSelect({
  id,
  label,
  none,
  value,
  options,
  onChange,
  className,
}: {
  id: string;
  label: string;
  /** The words for no choice, such as "No task". */
  none: string;
  value: string | null;
  options: { id: string; title: string }[];
  onChange: (id: string | null) => void;
  className?: string;
}) {
  // It may have been deleted on another page. Radix would show an empty box for it.
  const isListed = options.some((option) => option.id === value);
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5 text-left", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={isListed && value !== null ? value : NONE}
        onValueChange={(next) => onChange(next === NONE ? null : next)}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{none}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              <span dir="auto">{option.title}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
