import { cn } from "cn";

import { CalendarArt, TasksArt } from "@/components/illustrations/section-icons";
import { formatDate } from "@/lib/calendar/agenda";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import type { UpcomingDay, UpcomingItem } from "@/lib/calendar/upcoming";

/**
 * For the button or link with the day's name. It covers the whole card, so a click anywhere on the
 * card works and there is still only one Tab stop for each day.
 */
export const upcomingDayTarget =
  "text-left tabular-nums outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring";

/** One day with what is on it, for a list. `children` is its button or link. */
export function UpcomingDayCard({
  items,
  max = 4,
  emptyText,
  className,
  children,
}: {
  items: UpcomingItem[];
  max?: number;
  /** Only needed where a day can be empty. */
  emptyText?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <li
      className={cn(
        "relative flex min-w-0 flex-col gap-2 rounded-md border border-border bg-card p-3 text-card-foreground hover:bg-accent hover:text-accent-foreground",
        className,
      )}
    >
      <h3 className="text-sm font-bold">{children}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.slice(0, max).map((item) => (
            <Item key={item.key} item={item} />
          ))}
          {items.length > max && (
            <li className="text-sm text-muted-foreground tabular-nums">{items.length - max} more</li>
          )}
        </ul>
      )}
    </li>
  );
}

function Item({ item: { kind, title, when } }: { item: UpcomingItem }) {
  const Art = kind === "task" ? TasksArt : CalendarArt;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Art className="size-5" />
      <span className="sr-only">{kind === "task" ? "Task:" : "Event:"}</span>
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span className="line-clamp-2">{title}</span>{" "}
        <span className="block text-xs font-medium text-muted-foreground tabular-nums">{when}</span>
      </span>
    </li>
  );
}

/** "Today, Jan 2", "Tomorrow, Jan 3", then "Sun, Jan 4". */
export function upcomingDayName(day: UpcomingDay["day"], today: string): string {
  const date = formatDate(day, { month: "short", day: "numeric" });
  if (day === today) return `Today, ${date}`;
  if (day === toDate(toDayNumber(today) + 1)) return `Tomorrow, ${date}`;
  return `${formatDate(day, { weekday: "short" })}, ${date}`;
}
