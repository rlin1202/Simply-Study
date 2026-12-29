/** Focuses the day that Tab leads to: the chosen one or today. Otherwise the button for the
 * previous month gets the focus, and the arrow keys do nothing. */
export function focusDay(event: Event) {
  const content = event.currentTarget as HTMLElement;
  const day = content.querySelector<HTMLElement>('[role="grid"] button[tabindex="0"]');
  if (!day) return;
  event.preventDefault();
  day.focus();
}

/*
 * The calendar component works with dates at midnight in the browser's timezone. These two only
 * carry a day in and out of it. `new Date("2027-01-15")` would mean midnight in UTC, which is
 * still the 14th in New York.
 */
export function toPickerDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date);
}

export const fromPickerDate = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
