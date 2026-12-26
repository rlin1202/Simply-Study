export type PartOfDay = "morning" | "afternoon" | "evening";

/** Follows the clock in the user's time zone, not the server's. The night counts as evening. */
export function partOfDay(now: Date, timeZone: string): PartOfDay {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now),
  );
  if (hour < 5 || hour >= 18) return "evening";
  return hour < 12 ? "morning" : "afternoon";
}

/** "Good morning, Ada". */
export function greeting(firstName: string, now: Date, timeZone: string): string {
  const hello = `Good ${partOfDay(now, timeZone)}`;
  return firstName ? `${hello}, ${firstName}` : hello;
}
