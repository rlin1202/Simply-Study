import { formatterFor } from "@/lib/calendar/formatters";

/**
 * The calendar day at a moment in a timezone, such as "2026-12-25". Without the timezone, an
 * entry written on a New York evening would get tomorrow's date, because the server runs in UTC.
 */
export function dayIn(timezone: string, moment: Date): string {
  const parts = formatterFor({
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  // The day has no timezone, so read and write it in the same one. Any other could shift it.
  formatterFor({ ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

/** Shows a day such as "2026-12-25" as "Dec 25, 2026". */
export const formatDay = (day: string) => format(day, { dateStyle: "medium" });

/** "Friday, December 25" */
export const formatLongDay = (day: string) =>
  format(day, { weekday: "long", month: "long", day: "numeric" });

/** "Fri, Dec 25" */
export const formatShortDay = (day: string) =>
  format(day, { weekday: "short", month: "short", day: "numeric" });

/** The month of a day, or of a month such as "2026-12", as "December 2026". */
export const formatMonth = (day: string) =>
  format(`${day.slice(0, 7)}-01`, { month: "long", year: "numeric" });
