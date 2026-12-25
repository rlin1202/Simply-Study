/**
 * The calendar day at a moment in a timezone, such as "2026-12-25". Without the timezone, an
 * entry written on a New York evening would get tomorrow's date, because the server runs in UTC.
 */
export function dayIn(timezone: string, moment: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(moment);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
