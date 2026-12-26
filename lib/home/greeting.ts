/** "Good morning, Ada". Follows the clock in the user's time zone, not the server's. */
export function greeting(firstName: string, now: Date, timeZone: string): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now),
  );
  const partOfDay = hour < 5 || hour >= 18 ? "evening" : hour < 12 ? "morning" : "afternoon";
  return firstName ? `Good ${partOfDay}, ${firstName}` : `Good ${partOfDay}`;
}
