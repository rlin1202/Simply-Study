import { expect, it } from "vitest";

import { dayIn } from "@/lib/journal/day";

it.each([
  // 9 PM on December 25 in New York is already December 26 in UTC.
  ["America/New_York", "2026-12-26T02:00:00Z", "2026-12-25"],
  ["UTC", "2026-12-26T02:00:00Z", "2026-12-26"],
  ["Asia/Tokyo", "2026-12-31T15:00:00Z", "2027-01-01"],
  // Midnight on each side of the change to daylight saving time.
  ["America/New_York", "2027-03-14T04:59:59Z", "2027-03-13"],
  ["America/New_York", "2027-03-15T04:00:00Z", "2027-03-15"],
])("in %s at %s it is %s", (timezone, moment, expected) => {
  expect(dayIn(timezone, new Date(moment))).toBe(expected);
});
