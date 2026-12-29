import { ClockIcon } from "lucide-react";
import Link from "next/link";

import { TasksArt } from "@/components/illustrations/section-icons";
import { Badge } from "@/components/ui/badge";
import { insetFocusRing } from "@/components/ui/styles";
import type { PastDueTask } from "@/lib/home/agenda";

/** A row in a HomePanel. The card around it cuts off its corners. */
export const cardRow = `${insetFocusRing} flex min-h-13 items-center gap-3 px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground`;

/** Past due tasks, one per line. Past `max`, a link says how many more there are. */
export function PastDueList({ tasks, max }: { tasks: PastDueTask[]; max: number }) {
  return (
    <ul className="divide-y divide-border">
      {tasks.slice(0, max).map((task) => (
        <li key={task.id}>
          <Link href="/tasks" className={cardRow}>
            <TasksArt />
            {/* The badge goes under the title where a row is too narrow for both. */}
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <span className="min-w-0 flex-1 font-bold wrap-anywhere">{task.title}</span>{" "}
              <Badge variant="danger" className="tabular-nums">
                <ClockIcon aria-hidden />
                Past due · {task.when}
              </Badge>
            </span>
          </Link>
        </li>
      ))}
      {tasks.length > max && (
        <li>
          <Link href="/tasks" className={`${cardRow} text-muted-foreground tabular-nums`}>
            {tasks.length - max} more past due
          </Link>
        </li>
      )}
    </ul>
  );
}
