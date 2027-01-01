import { describe, expect, it } from "vitest";

import { followDates, type Source } from "@/lib/calendar/linked-dates";
import { movedKey, startDayOf } from "@/lib/calendar/repeat";
import { TimeZones } from "@/lib/ics/time";

import { parseOk, vcalendar, vevent } from "../ics/helpers";

const zones = new TimeZones();
const source = (start: string, rule?: string, ...lines: string[]): Source => {
  const length = start.includes("VALUE=DATE") ? [] : ["DURATION:PT1H"];
  const [event] = parseOk(vcalendar(vevent("UID:a", "SUMMARY:A", `DTSTART${start}`, ...length, ...(rule ? [`RRULE:${rule}`] : []), ...lines))).events;
  return { event, changed: new Map() };
};
/** At this time in New York, as the key of a date. */
const at = (wallTime: string) => zones.toInstant(Date.parse(`${wallTime}Z`), "America/New_York").toISOString();
/** Days and times in New York that a date moved to. Those that became nothing are left out. */
function follow(before: Source, after: Source, ...keys: string[]) {
  const show = (key: string) => {
    if (key.length === 10) return key;
    return new Date(zones.toWallTime(new Date(key), "America/New_York")).toISOString().slice(5, 16);
  };
  return Object.fromEntries([...followDates(before, after, keys, zones)].map(([from, to]) => [show(from), show(to)]));
}

const NY = ";TZID=America/New_York:";

describe("a class that only starts later", () => {
  const MWF = "FREQ=WEEKLY;BYDAY=MO,WE,FR";

  it("keeps the task of each date that it no longer has", () => {
    const [monday, wednesday] = [source(`${NY}20270104T090000`, MWF), source(`${NY}20270106T090000`, MWF)];
    expect(follow(monday, wednesday, at("2027-01-04T09:00"))).toEqual({});
    expect(follow(monday, wednesday, at("2027-01-04T09:00"), at("2027-01-06T09:00"), at("2027-01-11T09:00"))).toEqual({
      "01-06T09:00": "01-06T09:00",
      "01-11T09:00": "01-11T09:00",
    });
  });

  it("also with another hour, whole days, or a date that was canceled before", () => {
    const before = source(`${NY}20270104T090000`, MWF, "EXDATE;TZID=America/New_York:20270106T090000");
    const later = source(`${NY}20270106T100000`, MWF);
    expect(follow(before, later, at("2027-01-04T09:00"), at("2027-01-08T09:00"))).toEqual({ "01-08T09:00": "01-08T10:00" });
    const weekdays = "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
    const [monday, thursday] = ["20270104", "20270107"].map((day) => source(`;VALUE=DATE:${day}`, weekdays));
    expect(follow(monday, thursday, "2027-01-04", "2027-01-05", "2027-01-07")).toEqual({ "2027-01-07": "2027-01-07" });
  });

  it("moves the dates of a weekday that made room for another one, and no others", () => {
    const before = source(`${NY}20270104T090000`, MWF);
    const after = source(`${NY}20270105T090000`, "FREQ=WEEKLY;BYDAY=TU,WE,FR");
    const keys = ["2027-01-04T09:00", "2027-01-06T09:00", "2027-01-11T09:00"].map(at);
    expect(follow(before, after, ...keys)).toEqual({
      "01-04T09:00": "01-05T09:00",
      "01-06T09:00": "01-06T09:00",
      "01-11T09:00": "01-12T09:00",
    });
    // Back again.
    expect(follow(after, before, at("2027-01-05T09:00"), at("2027-01-12T09:00"))).toEqual({
      "01-05T09:00": "01-04T09:00",
      "01-12T09:00": "01-11T09:00",
    });
  });
});

describe("a class that a file has in UTC and then in its own timezone", () => {
  // On both sides of the clock changes of March 14 and November 7, 2027.
  it.each([
    ["8 PM, from winter", "20270302T010000Z", "20270301T200000", ["2027-03-01T20:00", "2027-03-11T20:00"], ["2027-03-15T21:00", "2027-03-16T21:00"]],
    ["11:30 PM, from winter", "20270302T043000Z", "20270301T233000", ["2027-03-01T23:30", "2027-03-11T23:30"], ["2027-03-16T00:30", "2027-03-17T00:30"]],
    ["8 PM, from summer", "20271019T000000Z", "20271018T200000", ["2027-10-18T20:00", "2027-11-04T20:00"], ["2027-11-08T19:00", "2027-11-09T19:00"]],
    ["midnight, from summer", "20271019T040000Z", "20271019T000000", ["2027-10-19T00:00", "2027-11-05T00:00"], ["2027-11-08T23:00", "2027-11-09T23:00"]],
  ])("keeps each date on its day: %s", (_, utc, local, same, shifted) => {
    const inUtc = source(`:${utc}`, "FREQ=WEEKLY;BYDAY=TU,WE,TH,FR");
    const isNextDay = local.slice(0, 8) !== utc.slice(0, 8);
    const inNewYork = source(`${NY}${local}`, `FREQ=WEEKLY;BYDAY=${isNextDay ? "MO,TU,WE,TH" : "TU,WE,TH,FR"}`);
    const time = `T${local.slice(9, 11)}:${local.slice(11, 13)}`;
    // The week after the change starts on its first day again.
    const first = { "20270301": "2027-03-15", "20271018": "2027-11-08", "20271019": "2027-11-09" }[local.slice(0, 8)]!;
    const second = new Date(Date.parse(first) + 86_400_000).toISOString().slice(0, 10);

    const expected = [...same, `${first}${time}`, `${second}${time}`].map((text) => text.slice(5));
    const written = [...same, ...shifted].map((text) => text.slice(5));
    expect(follow(inUtc, inNewYork, ...[...same, ...shifted].map(at))).toEqual(
      Object.fromEntries(written.map((from, index) => [from, expected[index]])),
    );
    expect(follow(inNewYork, inUtc, ...[...same, `${first}${time}`, `${second}${time}`].map(at))).toEqual(
      Object.fromEntries(expected.map((from, index) => [from, written[index]])),
    );
    // A date that the student deleted stays deleted on the same day.
    const series = ({ event }: Source) => ({ ...event, rrule: event.rrule! });
    expect(movedKey(series(inUtc), series(inNewYork), at(shifted[0]))).toBe(at(`${first}${time}`));
  });

  it("moves to the same day if only the timezone was wrong", () => {
    const daily = "FREQ=DAILY";
    const [wrong, right] = [source(":20270301T200000Z", daily), source(`${NY}20270301T200000`, daily)];
    expect(follow(wrong, right, "2027-03-10T20:00:00.000Z")).toEqual({ "03-10T15:00": "03-10T20:00" });
    const tokyo = source(";TZID=Asia/Tokyo:20270301T200000", daily);
    const [followed] = followDates(right, tokyo, [at("2027-03-10T20:00")], zones).values();
    expect(startDayOf({ ...tokyo.event, startsAt: new Date(followed) } as never, zones)).toBe("2027-03-10");
  });
});
