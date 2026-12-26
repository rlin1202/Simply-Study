import { expect, it } from "vitest";

import { parseTimezone, readTimezone } from "@/lib/auth/timezone";

it.each([
  ["America/New_York", "America/New_York"],
  ["UTC", "UTC"],
  [undefined, "UTC"],
  ["", "UTC"],
  ["Mars/Olympus_Mons", "UTC"],
  ["'; DROP TABLE user; --", "UTC"],
  ["+05:00", "UTC"],
])("parses %j as %s", (value, expected) => {
  expect(parseTimezone(value)).toBe(expected);
});

it.each([null, 5, { timeZone: "UTC" }, "", "+05:00", "Mars/Olympus_Mons"])("refuses %j", (value) => {
  expect(readTimezone(value)).toBeNull();
});
