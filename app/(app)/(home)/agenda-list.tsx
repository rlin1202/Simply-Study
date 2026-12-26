import { CalendarDaysIcon, ClockIcon, SquareKanbanIcon } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { insetFocusRing } from "@/components/ui/styles";
import type { AgendaRow } from "@/lib/home/agenda";

const rowLink = `${insetFocusRing} flex min-h-9 items-center gap-2 rounded-md py-1.5 text-sm hover:bg-accent hover:text-accent-foreground max-md:min-h-11`;

/** Tasks and events, one per line. Past `max`, a link says how many more there are. */
export function AgendaList({
  rows,
  max,
  more,
}: {
  rows: AgendaRow[];
  max: number;
  /** Where the rest can be seen, and what to call it, such as "past due". */
  more: { href: string; label: string };
}) {
  const hidden = rows.length - max;
  return (
    <ul className="divide-y divide-border">
      {rows.slice(0, max).map((row) => (
        <li key={row.key}>
          <Link href={row.href} className={rowLink}>
            <RowIcon kind={row.kind} />
            <span className="min-w-0 flex-1 break-words">{row.title}</span>{" "}
            <When row={row} />
          </Link>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <Link href={more.href} className={`${rowLink} text-muted-foreground tabular-nums`}>
            {hidden} more {more.label}
          </Link>
        </li>
      )}
    </ul>
  );
}

function RowIcon({ kind }: Pick<AgendaRow, "kind">) {
  const Icon = kind === "task" ? SquareKanbanIcon : CalendarDaysIcon;
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="sr-only">{kind === "task" ? "Task:" : "Event:"}</span>
    </>
  );
}

function When({ row: { when, isPastDue } }: { row: AgendaRow }) {
  if (isPastDue) {
    return (
      <Badge variant="danger" className="tabular-nums">
        <ClockIcon aria-hidden />
        Past due · {when}
      </Badge>
    );
  }
  return (
    <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{when}</span>
  );
}
