import { expect, it, vi } from "vitest";

import { formatTime } from "@/lib/calendar/agenda";
import { formatterFor } from "@/lib/calendar/formatters";
import { dayIn } from "@/lib/journal/day";

it("makes a formatter once for each timezone, however many dates there are", () => {
  const made = vi.spyOn(Intl, "DateTimeFormat");
  for (let i = 0; i < 500; i++) {
    dayIn("Pacific/Chatham", new Date(i));
    formatTime(new Date(i), "Pacific/Chatham");
  }
  expect(made).toHaveBeenCalledTimes(2);
  made.mockRestore();
});

it("keeps timezones and options apart, also after it has forgotten some", () => {
  const moment = new Date("2027-01-01T04:30Z");
  for (let i = 0; i < 120; i++) formatterFor({ minimumIntegerDigits: i } as Intl.DateTimeFormatOptions);
  expect([dayIn("UTC", moment), dayIn("America/New_York", moment)]).toEqual(["2027-01-01", "2026-12-31"]);
  expect(formatTime(moment, "UTC")).toBe("4:30 AM");
});
