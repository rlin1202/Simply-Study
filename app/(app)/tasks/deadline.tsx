import { CalendarIcon, ClockIcon, HourglassIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { BoardTask } from "@/db/queries/tasks";
import { useNow } from "@/lib/hooks/use-now";
import { formatDeadline, isOverdue } from "@/lib/tasks/deadline";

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
  // The server can't know if it is overdue. An empty space of about the same size keeps
  // the badges beside it on their line, and the cards below from moving later.
  if (now === null) {
    return (task.dueAt ?? task.dueDate) && <span aria-hidden className="h-5.5 w-32" />;
  }
  const label = formatDeadline(task, now, timeZone, withWeekday);
  if (label === null) return null;

  if (isOverdue(task, now, timeZone)) {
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
  if (planned.length === 0) return null;
  if (now === null) return <span aria-hidden className="h-5.5 w-40" />;
  // The first ones can end while the page is open.
  const next = planned.find(({ endsAt }) => endsAt.getTime() > now);
  if (!next) return null;
  const label = formatDeadline({ dueDate: null, dueAt: next.startsAt }, now, timeZone);
  return (
    <span className="flex min-h-5.5 items-center gap-1.5">
      <HourglassIcon aria-hidden className="size-3.5" />
      Planned {label}
    </span>
  );
}
