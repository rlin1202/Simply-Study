import { cn } from "cn";
import { CalendarIcon, ClockIcon, HourglassIcon } from "lucide-react";
import { useState } from "react";

import { Badge, badgeVariants } from "@/components/ui/badge";
import type { BoardTask } from "@/db/queries/tasks";
import { useNow } from "@/lib/hooks/use-now";
import { formatDeadline, isOverdue } from "@/lib/tasks/deadline";

/**
 * Takes the room of a date in the server's HTML, or a card would grow just after the page appears and
 * the cards below would move away from a press. The browser can see another minute than the server did,
 * so its text may differ. It is never shown and only there until the browser has loaded.
 */
function DateRoom({ text, isBadge = false }: { text: string; isBadge?: boolean }) {
  return (
    <span
      aria-hidden
      suppressHydrationWarning
      // The icon and the gap beside it are 20px. Without a badge there is no other padding.
      className={cn("invisible min-h-5.5", isBadge ? cn(badgeVariants(), "pl-7") : "flex items-center pl-5")}
    >
      {text}
    </span>
  );
}

export function Deadline({
  task,
  timeZone,
  withWeekday = false,
}: {
  task: Pick<BoardTask, "dueDate" | "dueAt" | "status">;
  timeZone: string;
  withWeekday?: boolean;
}) {
  const now = useNow();
  const [firstNow] = useState(() => Date.now());
  const label = formatDeadline(task, now ?? firstNow, timeZone, withWeekday);
  if (label === null) return null;

  const isLate = isOverdue(task, now ?? firstNow, timeZone);
  if (now === null) return <DateRoom text={isLate ? `Past due · ${label}` : `Due ${label}`} isBadge={isLate} />;
  if (isLate) {
    return (
      <Badge variant="danger">
        <ClockIcon aria-hidden />
        Past due · {label}
      </Badge>
    );
  }
  return (
    // As high as the badge of an overdue task.
    <span className="flex min-h-5.5 items-center gap-1.5">
      <CalendarIcon aria-hidden className="size-3.5" />
      Due {label}
    </span>
  );
}

/** When the student wants to work on it, with the same icon as in the calendar. */
export function NextPlanned({
  planned,
  timeZone,
}: {
  planned: BoardTask["planned"];
  timeZone: string;
}) {
  const now = useNow();
  const [firstNow] = useState(() => Date.now());
  // The first ones can end while the page is open.
  const next = planned.find(({ endsAt }) => endsAt.getTime() > (now ?? firstNow));
  // Keeps the room also if one ends between the server's HTML and the browser, so that both agree.
  if (now === null && planned.length > 0) {
    const { startsAt } = next ?? planned[planned.length - 1];
    return <DateRoom text={`Planned ${formatDeadline({ dueDate: null, dueAt: startsAt }, firstNow, timeZone)}`} />;
  }
  if (!next || now === null) return null;
  const label = formatDeadline({ dueDate: null, dueAt: next.startsAt }, now, timeZone);
  return (
    <span className="flex min-h-5.5 items-center gap-1.5">
      <HourglassIcon aria-hidden className="size-3.5" />
      Planned {label}
    </span>
  );
}
