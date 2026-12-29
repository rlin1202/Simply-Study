import { cn } from "cn";
import { ClockIcon } from "lucide-react";
import Link from "next/link";

import { CalendarArt, TasksArt } from "@/components/illustrations/section-icons";
import { Badge } from "@/components/ui/badge";
import { insetFocusRing } from "@/components/ui/styles";
import type { AgendaRow } from "@/lib/home/agenda";

type ListProps = {
  rows: AgendaRow[];
  max: number;
  /** Where the rest can be seen, and what to call it, such as "past due". */
  more: { href: string; label: string };
};

/** A row in a HomePanel. The card around it cuts off its corners. */
export const cardRow = `${insetFocusRing} flex min-h-13 items-center gap-3 px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground`;

/** Past due tasks, one per line. Past `max`, a link says how many more there are. */
export function PastDueList({ rows, max, more }: ListProps) {
  return (
    <ul className="divide-y divide-border">
      {rows.slice(0, max).map((row) => (
        <li key={row.key}>
          <Link href={row.href} className={cardRow}>
            <TasksArt />
            {/* The badge goes under the title where a row is too narrow for both. */}
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <span className="min-w-0 flex-1 font-bold wrap-anywhere">{row.title}</span>{" "}
              <Badge variant="danger" className="tabular-nums">
                <ClockIcon aria-hidden />
                Past due · {row.when}
              </Badge>
            </span>
          </Link>
        </li>
      ))}
      {rows.length > max && (
        <li>
          <Link href={more.href} className={`${cardRow} text-muted-foreground tabular-nums`}>
            {rows.length - max} more {more.label}
          </Link>
        </li>
      )}
    </ul>
  );
}

/** What is on one day, as small cards that also fit in a narrow column. */
export function DayList({ rows, max, more }: ListProps) {
  return (
    <ul className="flex flex-col gap-1.5">
      {rows.slice(0, max).map((row) => (
        // The card is the list item, so its decorative border is not the border of a control.
        <li key={row.key} className="rounded-md border border-border bg-card text-card-foreground">
          <Link
            href={row.href}
            className={cn(
              insetFocusRing,
              "flex min-h-11 items-center gap-3 rounded-md p-2 text-sm hover:bg-accent hover:text-accent-foreground xl:flex-col xl:items-start xl:gap-1.5",
            )}
          >
            <RowIcon kind={row.kind} />
            <span className="w-full min-w-0 wrap-anywhere">
              <span className="block font-bold xl:line-clamp-4 xl:hyphens-auto">{row.title}</span>{" "}
              <span className="block text-xs font-medium text-muted-foreground tabular-nums">
                {row.when}
              </span>
            </span>
          </Link>
        </li>
      ))}
      {rows.length > max && (
        <li>
          <Link
            href={more.href}
            className={`${insetFocusRing} flex min-h-9 items-center rounded-md px-2 text-sm text-muted-foreground tabular-nums hover:bg-accent hover:text-accent-foreground touch:min-h-11`}
          >
            {rows.length - max} more {more.label}
          </Link>
        </li>
      )}
    </ul>
  );
}

function RowIcon({ kind }: Pick<AgendaRow, "kind">) {
  const Art = kind === "task" ? TasksArt : CalendarArt;
  return (
    <>
      <Art className="xl:size-5" />
      <span className="sr-only">{kind === "task" ? "Task:" : "Event:"}</span>
    </>
  );
}
