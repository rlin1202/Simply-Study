import { expect, it } from "vitest";

import { readTimezone } from "@/lib/auth/timezone";
import { haveSameClock, listTimezones, timezoneLabel } from "@/lib/settings/timezones";

it("puts the city first in a label", () => {
  expect(timezoneLabel("America/New_York")).toBe("New York");
  expect(timezoneLabel("America/Argentina/Buenos_Aires")).toBe("Buenos Aires, Argentina");
  expect(timezoneLabel("UTC")).toBe("UTC");
});

it("lists only zones that can be saved, each once, and always the saved one", () => {
  const names = listTimezones("Asia/Kolkata").flatMap(({ zones }) => zones.map(({ name }) => name));

  expect(names).toEqual(expect.arrayContaining(["America/New_York", "UTC", "Asia/Kolkata"]));
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter((name) => readTimezone(name) === null)).toEqual([]);
});

it("compares what clocks show instead of names", () => {
  const winter = Date.parse("2027-01-15T12:00:00Z");

  expect(haveSameClock("Asia/Kolkata", "Asia/Calcutta", winter)).toBe(true);
  expect(haveSameClock("America/New_York", "Asia/Tokyo", winter)).toBe(false);
  // The same in January, but only Denver changes its clocks in spring.
  expect(haveSameClock("America/Denver", "America/Phoenix", winter)).toBe(false);
});
