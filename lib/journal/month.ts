import { dayNumberOf, startOfWeek, toDate } from "@/lib/calendar/days";

/** "2026-12-25" is in "2026-12". */
export const monthOf = (day: string) => day.slice(0, 7);

/** The weeks of a month such as "2026-12", from Sunday. Days of other months are null. O(1). */
export function weeksOf(month: string): (string | null)[][] {
  const [year, number] = month.split("-").map(Number);
  const last = dayNumberOf(year, number + 1, 0);
  const weeks: (string | null)[][] = [];
  for (let first = startOfWeek(dayNumberOf(year, number, 1), 0); first <= last; first += 7) {
    const days = Array.from({ length: 7 }, (_, i) => toDate(first + i));
    weeks.push(days.map((day) => (monthOf(day) === month ? day : null)));
  }
  return weeks;
}

/** Puts entries that are sorted by month under their month. O(n). */
export function groupByMonth<Entry extends { entryDate: string }>(entries: Entry[]) {
  const months: { month: string; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const month = monthOf(entry.entryDate);
    if (months.at(-1)?.month === month) months.at(-1)!.entries.push(entry);
    else months.push({ month, entries: [entry] });
  }
  return months;
}
