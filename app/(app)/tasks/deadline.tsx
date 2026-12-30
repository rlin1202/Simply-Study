import { CalendarIcon, ClockIcon } from "lucide-react";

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
    return (task.dueAt ?? task.dueDate) && <span aria-hidden className="h-5.5 w-28" />;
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
      {withWeekday ? (
        `Due ${label}`
      ) : (
        <>
          <span className="sr-only">Due</span>
          {label}
        </>
      )}
    </span>
  );
}
