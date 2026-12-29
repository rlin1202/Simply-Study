"use client";

import { CalendarIcon } from "lucide-react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { formatDate } from "@/lib/calendar/agenda";
import { useNow } from "@/lib/hooks/use-now";
import { newDates } from "@/lib/tasks/new-date";

/** The quick choices for a new deadline, for a menu. "Next week" also says which day that is. */
export function NewDateItems({
  prefix,
  timeZone,
  onChoose,
}: {
  /** Where the menu doesn't say what the dates are for, such as "Due" for "Due tomorrow". */
  prefix?: string;
  timeZone: string;
  onChoose: (day: string) => void;
}) {
  const now = useNow();
  if (now === null) return null;
  return newDates(new Date(now), timeZone).map(({ label, day }) => (
    <DropdownMenuItem key={label} onSelect={() => onChoose(day)}>
      <CalendarIcon aria-hidden />
      <span className="flex-1">{prefix ? `${prefix} ${label.toLowerCase()}` : label}</span>{" "}
      <span className="text-xs text-muted-foreground tabular-nums">
        {formatDate(day, { weekday: "short", month: "short", day: "numeric" })}
      </span>
    </DropdownMenuItem>
  ));
}
