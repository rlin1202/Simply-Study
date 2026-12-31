import { describe, expect, it } from "vitest";

import { MAX_EVENTS, MAX_FILE_BYTES, MAX_SERIES, MAX_UID_LENGTH } from "@/lib/ics/limits";
import { parseIcsFile } from "@/lib/ics/parse";

import { encode, parse, parseEvent, parseOk, skipReason, vcalendar, vevent } from "./helpers";

const iso = (date: Date | null) => date?.toISOString();

describe("a Canvas export", () => {
  it("reads assignments and all-day events into calendar_events fields", () => {
    const file = parseOk(
      vcalendar(
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Ryan Calendar (Canvas)",
        vevent(
          "DTSTAMP:20250101T000000Z",
          "UID:event-assignment-101",
          "DTSTART:20250116T045900Z",
          "DTEND:20250116T045900Z",
          "CLASS:PUBLIC",
          "DESCRIPTION:Read chapter 1\\, then answer:\\n1) Why\\; 2) How",
          "SEQUENCE:0",
          "SUMMARY:Problem Set 1 [CS 101]",
          "URL;VALUE=URI:https://school.example/calendar?event_id=1&include_contexts=c",
          " ourse_5#assignment_101",
        ),
        // Canvas repeats the VALUE parameter and leaves out DTEND.
        vevent(
          "UID:event-calendar-event-7",
          "DTSTART;VALUE=DATE;VALUE=DATE:20250120",
          "SUMMARY:No class",
        ),
      ),
    );

    expect(file.name).toBe("Ryan Calendar (Canvas)");
    expect(file.issues).toEqual([]);
    expect(file.events).toEqual([
      {
        icsUid: "event-assignment-101",
        recurrenceId: "",
        title: "Problem Set 1 [CS 101]",
        description: "Read chapter 1, then answer:\n1) Why; 2) How",
        url: "https://school.example/calendar?event_id=1&include_contexts=course_5#assignment_101",
        isAllDay: false,
        startDate: null,
        endDate: null,
        startsAt: new Date("2025-01-16T04:59:00Z"),
        endsAt: new Date("2025-01-16T04:59:00Z"),
        timezone: "UTC",
        rrule: null,
        rruleUntilAt: null,
        exdates: [],
      },
      {
        icsUid: "event-calendar-event-7",
        recurrenceId: "",
        title: "No class",
        description: null,
        url: null,
        isAllDay: true,
        startDate: "2025-01-20",
        endDate: "2025-01-21",
        startsAt: null,
        endsAt: null,
        timezone: null,
        rrule: null,
        rruleUntilAt: null,
        exdates: [],
      },
    ]);
  });
});

describe("files that are refused", () => {
  it.each([
    ["an empty file", "", "not_a_calendar"],
    ["a web page", "<!DOCTYPE html>\n<html></html>", "not_a_calendar"],
    ["an event outside a calendar", vevent("UID:1"), "not_a_calendar"],
    ["a file cut off inside an event", "BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1", "truncated"],
    ["a file cut off between events", `BEGIN:VCALENDAR\n${vevent("UID:1")}\n`, "truncated"],
    ["wrong nesting", "BEGIN:VCALENDAR\nBEGIN:VEVENT\nEND:VCALENDAR\n", "malformed"],
    ["an event in an event", vcalendar(vevent(vevent("UID:1"))), "malformed"],
  ])("refuses %s", (_, text, error) => {
    expect(parse(text)).toEqual({ ok: false, error });
  });

  it("refuses a file over the size limit and accepts one at the limit", () => {
    const calendar = encode(vcalendar());
    const padded = (size: number) => {
      const bytes = new Uint8Array(size).fill("\n".charCodeAt(0));
      bytes.set(calendar);
      return bytes;
    };
    expect(parse(padded(MAX_FILE_BYTES)).ok).toBe(true);
    expect(parse(padded(MAX_FILE_BYTES + 1))).toEqual({ ok: false, error: "too_large" });
  });

  it("refuses a file with too many events instead of importing some of them", () => {
    const events = (count: number) =>
      Array.from({ length: count }, (_, i) => vevent(`UID:${i}`, "DTSTART:20250110"));
    expect(parseOk(vcalendar(...events(MAX_EVENTS))).events).toHaveLength(MAX_EVENTS);
    expect(parse(vcalendar(...events(MAX_EVENTS + 1)))).toEqual({
      ok: false,
      error: "too_many_events",
    });
  });

  it("throws if the caller passes an unknown time zone", () => {
    expect(() => parseIcsFile(encode(vcalendar()), { defaultTimeZone: "Nope" })).toThrow(RangeError);
  });
});

describe("lines and text", () => {
  it("joins a line that was folded inside a UTF-8 character", () => {
    const [before, after] = vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY:Caf|")).split("|");
    const bytes = new Uint8Array([
      ...encode(before),
      0xc3, // first half of "é"
      ...encode("\r\n "),
      0xa9,
      ...encode(after),
    ]);
    expect(parseOk(bytes).events[0].title).toBe("Café");
  });

  const german = vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY:Prüfung: Größe\r\n  & Maß"));
  const utf16 = (isLittle: boolean) => {
    const view = new DataView(new ArrayBuffer(2 * german.length + 2));
    [0xfeff, ...german].forEach((c, i) => view.setUint16(2 * i, typeof c === "string" ? c.charCodeAt(0) : c, isLittle));
    return new Uint8Array(view.buffer);
  };
  it.each([
    ["Windows-1252", Uint8Array.from(german, (character) => character.charCodeAt(0)), true],
    ["UTF-16, low byte first", utf16(true), false],
    ["UTF-16, high byte first", utf16(false), false],
    ["UTF-8", encode(german), false],
  ])("reads the letters of a file in %s", (_, bytes, hasUncertainLetters) => {
    const file = parseOk(bytes);
    expect(file.events[0].title).toBe("Prüfung: Größe & Maß");
    expect(file.hasUncertainLetters).toBe(hasUncertainLetters);
  });

  it("keeps the good accents of a UTF-8 file with a broken byte, and one with a real replacement sign", () => {
    const [before, after] = german.split("SUMMARY:");
    const broken = parseOk(new Uint8Array([...encode(`${before}SUMMARY:`), 0xff, ...encode(after)]));
    expect(broken.events[0].title).toBe("\uFFFDPrüfung: Größe & Maß");
    expect(broken.hasUncertainLetters).toBe(true);
    const real = parseOk(vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY:Caf\uFFFD")));
    expect([real.events[0].title, real.hasUncertainLetters]).toEqual(["Caf\uFFFD", false]);
  });

  it("reads the older format also when letters before a quotation mark look good by chance", () => {
    const [before, after] = vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY:X")).split("X");
    // "Müller, Übung für „Spaß“", where the last two bytes are also a letter in UTF-8.
    const title = [0x4d, 0xfc, ...encode("ller, "), 0xdc, ...encode("bung f"), 0xfc, ...encode("r "), 0x84, ...encode("Spa"), 0xdf, 0x93];
    const { events } = parseOk(new Uint8Array([...encode(before), ...title, ...encode(after)]));
    expect(events[0].title).toBe("Müller, Übung für „Spaß“");
  });

  it("keeps the good accents of a UTF-8 file in which more letters are cut off than good", () => {
    const cut = [...encode("Pr"), 0xc3, ...encode("fung Gr"), 0xc3, ...encode("e")];
    const [before, after] = vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY: Maß")).split("SUMMARY:");
    const { events } = parseOk(new Uint8Array([...encode(`${before}SUMMARY:`), ...cut, ...encode(after)]));
    expect(events[0].title).toBe("Pr\uFFFDfung Gr\uFFFDe Maß");
  });

  it.each(["\n", "\r", "\r\n"])("accepts %j line endings and a byte order mark", (newline) => {
    const text = vcalendar(vevent("UID:1", "DTSTART:20250110", "SUMMARY:Lab"));
    expect(parseOk(`\uFEFF${text.replaceAll("\r\n", newline)}`).events[0].title).toBe("Lab");
  });

  it("does not split on a colon or semicolon inside quotes", () => {
    expect(parseEvent('SUMMARY;ALTREP="http://x.example/;a:b":Lab').title).toBe("Lab");
  });

  it("ignores lines that are not properties, and properties of nested components", () => {
    const event = parseEvent(
      "SUMMARY:Lab",
      "an unfolded line",
      "BEGIN:VALARM",
      "SUMMARY:Reminder",
      "END:VALARM",
    );
    expect(event.title).toBe("Lab");
  });

  it("does not unescape twice", () => {
    expect(parseEvent("DESCRIPTION:C:\\\\new").description).toBe("C:\\new");
  });

  it("removes NUL, which Postgres cannot store", () => {
    expect(parseEvent("SUMMARY:La\u0000b").title).toBe("Lab");
  });

  it("shortens long text without cutting an emoji in half", () => {
    const { title } = parseEvent(`SUMMARY:${"a".repeat(498)}😀😀`);
    expect(title).toBe(`${"a".repeat(498)}…`);
  });

  it("names an event that has no title", () => {
    expect(parseEvent("SUMMARY:  ").title).toBe("Untitled event");
  });

  it.each([
    ["https://x.example/a", "https://x.example/a"],
    ["HTTP://X.example", "http://x.example/"],
    ["javascript:alert(1)", null],
    ["data:text/html,hi", null],
    ["not a url", null],
    [`https://x.example/${"a".repeat(3_000)}`, null],
  ])("reads the URL %s as %s", (url, expected) => {
    expect(parseEvent(`URL:${url}`).url).toBe(expected);
  });
});

describe("times", () => {
  it.each([
    ["UTC", "DTSTART:20250710T130000Z", "2025-07-10T13:00:00.000Z", "UTC"],
    ["an IANA zone", "DTSTART;TZID=America/Chicago:20250710T090000", "2025-07-10T14:00:00.000Z", "America/Chicago"],
    ["a quoted zone", 'DTSTART;TZID="Asia/Tokyo":20250710T090000', "2025-07-10T00:00:00.000Z", "Asia/Tokyo"],
    ["a Windows zone", "DTSTART;TZID=Pacific Standard Time:20250710T090000", "2025-07-10T16:00:00.000Z", "America/Los_Angeles"],
    ["a prefixed zone", "DTSTART;TZID=/mozilla.org/20050126_1/Europe/Paris:20250710T090000", "2025-07-10T07:00:00.000Z", "Europe/Paris"],
    ["the user's zone", "DTSTART:20250710T090000", "2025-07-10T13:00:00.000Z", "America/New_York"],
    // On March 9, 2025, New York clocks jump from 2:00 to 3:00, so 2:30 does not exist.
    ["a skipped time", "DTSTART:20250309T023000", "2025-03-09T07:30:00.000Z", "America/New_York"],
    // On November 2, 2025, 1:30 happens twice. RFC 5545 picks the first.
    ["a repeated time", "DTSTART:20251102T013000", "2025-11-02T05:30:00.000Z", "America/New_York"],
    ["the hour after a change", "DTSTART:20251102T020000", "2025-11-02T07:00:00.000Z", "America/New_York"],
  ])("reads %s", (_, line, instant, timezone) => {
    const event = parseEvent(line);
    expect(iso(event.startsAt)).toBe(instant);
    expect(event.timezone).toBe(timezone);
  });

  it("prefers the calendar's own zone over the user's", () => {
    const { events } = parseOk(
      vcalendar("X-WR-TIMEZONE:Asia/Tokyo", vevent("UID:1", "DTSTART:20250710T090000")),
    );
    expect(iso(events[0].startsAt)).toBe("2025-07-10T00:00:00.000Z");
  });

  it.each([
    ["no start", [], "invalid_start"],
    ["February 30", ["DTSTART:20250230"], "invalid_start"],
    ["hour 25", ["DTSTART:20250110T250000Z"], "invalid_start"],
    ["the year 0001", ["DTSTART:00010101T000000Z"], "invalid_start"],
    ["an unknown zone", ["DTSTART;TZID=Campus Time:20250110T090000"], "unknown_time_zone"],
    ["an offset as a zone", ['DTSTART;TZID="+05:00":20250110T090000'], "unknown_time_zone"],
  ])("skips an event with %s", (_, lines, code) => {
    expect(skipReason(...lines)).toBe(code);
  });

  it.each([
    ["DTEND", "DTEND:20250110T153000Z", "2025-01-10T15:30:00.000Z"],
    ["DURATION", "DURATION:PT1H30M", "2025-01-10T15:30:00.000Z"],
    ["nothing", "CLASS:PUBLIC", "2025-01-10T14:00:00.000Z"],
    ["an end before the start", "DTEND:20250109T140000Z", "2025-01-10T14:00:00.000Z"],
    ["a negative duration", "DURATION:-PT1H", "2025-01-10T14:00:00.000Z"],
    ["an invalid end", "DTEND:soon", "2025-01-10T14:00:00.000Z"],
  ])("ends a timed event using %s", (_, line, expected) => {
    expect(iso(parseEvent("DTSTART:20250110T140000Z", line).endsAt)).toBe(expected);
  });

  it("counts days in a duration by the calendar and hours exactly, across a clock change", () => {
    const start = "DTSTART;TZID=America/New_York:20250308T120000";
    expect(iso(parseEvent(start, "DURATION:P1D").endsAt)).toBe("2025-03-09T16:00:00.000Z");
    expect(iso(parseEvent(start, "DURATION:PT24H").endsAt)).toBe("2025-03-09T17:00:00.000Z");
  });

  it.each([
    ["an exclusive DTEND", "DTEND;VALUE=DATE:20250112", "2025-01-12"],
    ["DURATION", "DURATION:P1W", "2025-01-17"],
    ["nothing", "CLASS:PUBLIC", "2025-01-11"],
    ["an end equal to the start", "DTEND;VALUE=DATE:20250110", "2025-01-11"],
  ])("ends an all-day event using %s", (_, line, expected) => {
    expect(parseEvent("DTSTART;VALUE=DATE:20250110", line).endDate).toBe(expected);
  });
});

describe("recurrence", () => {
  const start = "DTSTART;TZID=America/New_York:20250106T090000";

  it("reads a rule with UNTIL and its excluded dates in one format", () => {
    const event = parseEvent(
      start,
      "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20250501T035959Z",
      "EXDATE;TZID=America/New_York:20250120T090000,20250113T090000",
      "EXDATE;VALUE=DATE:20250317",
      "EXDATE:20250120T140000Z",
    );
    expect(event.rrule).toBe("FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20250501T035959Z");
    expect(iso(event.rruleUntilAt)).toBe("2025-05-01T03:59:59.000Z");
    expect(event.exdates).toEqual([
      "2025-01-13T14:00:00.000Z",
      "2025-01-20T14:00:00.000Z",
      // Daylight saving time has started, so 9:00 is one hour earlier in UTC.
      "2025-03-17T13:00:00.000Z",
    ]);
  });

  it("keeps the last day of a date-only UNTIL", () => {
    const timed = parseEvent(start, "RRULE:FREQ=DAILY;UNTIL=20250110");
    expect(iso(timed.rruleUntilAt)).toBe("2025-01-11T04:59:59.000Z");
    const allDay = parseEvent("DTSTART:20250106", "RRULE:FREQ=DAILY;UNTIL=20250110");
    expect(iso(allDay.rruleUntilAt)).toBe("2025-01-10T23:59:59.000Z");
  });

  it("reports a COUNT rule that it can no longer check, instead of guessing its end", () => {
    const daily = (uid: string, zone: string, count: number) =>
      vevent(`UID:${uid}`, `DTSTART;TZID=${zone}:20250308T023000`, `RRULE:FREQ=DAILY;COUNT=${count}`);
    const long = (zone: string) => Array.from({ length: 15 }, (_, i) => daily(`${i}`, zone, 3_600));
    const last = daily("last", "America/New_York", 3);

    // Series in UTC need no checks, so they don't use up the limit.
    const { events } = parseOk(vcalendar(...long("Etc/UTC"), last));
    // The clock skips 2:30 on March 9, so the third class is on March 11.
    expect(iso(events.at(-1)!.rruleUntilAt)).toBe("2025-03-11T06:30:00.000Z");

    const file = parseOk(vcalendar(...long("America/New_York"), last));
    expect(file.unreadableUids).toContain("last");
    expect(file.issues.at(-1)).toMatchObject({ code: "unsupported_recurrence", isImported: false });
  });

  it("works out the last instant from COUNT", () => {
    // The 10th Monday is after daylight saving time begins, so 9:00 is 13:00 in UTC.
    const timed = parseEvent(start, "RRULE:FREQ=WEEKLY;COUNT=10");
    expect(iso(timed.rruleUntilAt)).toBe("2025-03-10T13:00:00.000Z");
    const allDay = parseEvent("DTSTART:20250106", "RRULE:FREQ=DAILY;COUNT=5");
    expect(iso(allDay.rruleUntilAt)).toBe("2025-01-10T23:59:59.000Z");
    expect(parseEvent(start, "RRULE:FREQ=DAILY").rruleUntilAt).toBeNull();
  });

  it.each([
    ["FREQ=SECONDLY", "unsupported_recurrence"],
    ["FREQ=DAILY;BYSECOND=1,2,3", "unsupported_recurrence"],
    ["COUNT=3", "unsupported_recurrence"],
    ["FREQ=YEARLY;BYWEEKNO=20", "unsupported_recurrence"],
    ["FREQ=DAILY;constructor=1", "unsupported_recurrence"],
    ["FREQ=DAILY;INTERVAL=0", "invalid_recurrence"],
    ["FREQ=DAILY;COUNT=2;UNTIL=20250110", "invalid_recurrence"],
    ["FREQ=DAILY;UNTIL=20250230", "invalid_recurrence"],
    ["FREQ=DAILY;FREQ=WEEKLY", "invalid_recurrence"],
    ["FREQ=YEARLY;BYMONTH=99", "invalid_recurrence"],
    ["FREQ=YEARLY;BYMONTH=-1", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYMONTHDAY=0", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYMONTHDAY=1,32", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYDAY=0MO", "invalid_recurrence"],
    ["FREQ=WEEKLY;BYDAY=2MO", "invalid_recurrence"],
    ["FREQ=WEEKLY;BYMONTHDAY=1", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYYEARDAY=1", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYWEEKNO=1", "invalid_recurrence"],
    ["FREQ=MONTHLY;BYSETPOS=1", "invalid_recurrence"],
    [`FREQ=MONTHLY;BYMONTHDAY=${"1,".repeat(300)}1`, "invalid_recurrence"],
  ])("skips an event with the rule %s", (rule, code) => {
    expect(skipReason(start, `RRULE:${rule}`)).toBe(code);
  });

  it.each([
    "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;WKST=SU",
    "FREQ=MONTHLY;BYDAY=2MO,-1FR",
    "FREQ=MONTHLY;BYMONTHDAY=-1",
    "FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1",
    "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH",
    "FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO",
  ])("accepts the rule %s", (rule) => {
    expect(parseEvent(start, `RRULE:${rule}`).rrule).toBe(rule);
  });

  it("imports a series with extra dates and reports what is missing", () => {
    const file = parseOk(
      vcalendar(vevent("UID:1", "SUMMARY:Lab", start, "RRULE:FREQ=DAILY", "RDATE:20250301T140000Z")),
    );
    expect(file.events).toHaveLength(1);
    expect(file.issues).toEqual([{ code: "extra_dates_ignored", title: "Lab", isImported: true }]);
    expect(file.unreadableUids).toEqual([]);
  });

  it("puts a series before its changed occurrence, with the original time in UTC", () => {
    const { events } = parseOk(
      vcalendar(
        vevent("UID:1", "RECURRENCE-ID;TZID=America/New_York:20250113T090000", "DTSTART:20250114T150000Z"),
        vevent("UID:1", start, "RRULE:FREQ=WEEKLY"),
      ),
    );
    expect(events.map((event) => event.recurrenceId)).toEqual(["", "2025-01-13T14:00:00.000Z"]);
  });

  it("turns a cancelled occurrence into an excluded date", () => {
    const { events } = parseOk(
      vcalendar(
        vevent("UID:1", start, "RRULE:FREQ=WEEKLY"),
        vevent("UID:1", "RECURRENCE-ID:20250113T140000Z", "STATUS:CANCELLED"),
      ),
    );
    expect(events).toHaveLength(1);
    expect(events[0].exdates).toEqual(["2025-01-13T14:00:00.000Z"]);
  });

  it("cancels the changed occurrences of a cancelled series", () => {
    const { events, issues } = parseOk(
      vcalendar(
        vevent("UID:1", "RECURRENCE-ID:20250113T140000Z", "DTSTART:20250114T150000Z"),
        vevent("UID:1", start, "RRULE:FREQ=WEEKLY", "STATUS:CANCELLED"),
      ),
    );
    expect([events, issues]).toEqual([[], []]);
  });

  it("skips a change to all later occurrences", () => {
    expect(skipReason("RECURRENCE-ID;RANGE=THISANDFUTURE:20250113T140000Z", start)).toBe(
      "unsupported_recurrence",
    );
  });
});

describe("identity", () => {
  it("keeps the highest SEQUENCE of a repeated event, then the last one", () => {
    const version = (sequence: number, title: string) =>
      vevent("UID:1", "DTSTART:20250110", `SEQUENCE:${sequence}`, `SUMMARY:${title}`);
    const titles = (...events: string[]) =>
      parseOk(vcalendar(...events)).events.map((event) => event.title);
    expect(titles(version(2, "new"), version(1, "old"))).toEqual(["new"]);
    expect(titles(version(1, "first"), version(1, "last"))).toEqual(["last"]);
  });

  it("does not merge UIDs that differ only in spaces, or repair one with control characters", () => {
    const { events, issues } = parseOk(
      vcalendar(
        ...["class 1", "class  1", "class\u00001"].map((uid) =>
          vevent(`UID:${uid}`, "DTSTART:20250110"),
        ),
      ),
    );
    expect(events.map((event) => event.icsUid)).toEqual(["class 1", "class  1"]);
    expect(issues.map((issue) => issue.code)).toEqual(["invalid_uid"]);
  });

  it("leaves out cancelled events without reporting a problem", () => {
    const event = vevent("UID:1", "DTSTART:20250110", "STATUS:CANCELLED");
    expect(parseOk(vcalendar(event))).toMatchObject({ events: [], issues: [], unreadableUids: [] });
    const cancellation = vcalendar("METHOD:CANCEL", vevent("UID:1", "DTSTART:20250110"));
    expect(parseOk(cancellation).events).toEqual([]);
  });

  it("skips a bad event, imports the rest, and says which one was unreadable", () => {
    const file = parseOk(
      vcalendar(
        vevent("UID:bad", "SUMMARY:Broken", "DTSTART:tomorrow"),
        vevent("UID:good", "DTSTART:20250110"),
        vevent("SUMMARY:No id", "DTSTART:20250110"),
        vevent(`UID:${"x".repeat(MAX_UID_LENGTH + 1)}`, "DTSTART:20250110"),
      ),
    );
    expect(file.events.map((event) => event.icsUid)).toEqual(["good"]);
    expect(file.issues.map((issue) => [issue.code, issue.title])).toEqual([
      ["missing_uid", "No id"],
      ["invalid_uid", "Untitled event"],
      ["invalid_start", "Broken"],
    ]);
    expect(file.unreadableUids).toContain("bad");
  });
});

describe("events that share a UID", () => {
  const twins = (...second: string[]) =>
    parseOk(
      vcalendar(
        vevent("UID:1", "DTSTART:20250110", "SUMMARY:Midterm"),
        vevent("UID:1", "SUMMARY:Final", ...second),
      ),
    );

  it("reports the one that is left out when they are on different dates", () => {
    const { events, issues } = twins("DTSTART:20250310");
    expect(events.map(({ title }) => title)).toEqual(["Final"]);
    expect(issues).toEqual([{ code: "duplicate_uid", title: "Midterm", isImported: false }]);
  });

  it("says nothing about a copy or a newer version", () => {
    expect(twins("DTSTART:20250110").issues).toEqual([]);
    expect(twins("DTSTART:20250310", "SEQUENCE:1").issues).toEqual([]);
  });
});

describe("limits for repeating events", () => {
  const series = (count: number, rule: string) =>
    parseOk(
      vcalendar(
        ...Array.from({ length: count }, (_, i) =>
          vevent(`UID:${i}`, "DTSTART:20250110T140000Z", `RRULE:${rule}`),
        ),
      ),
    );

  it("imports 1,000 of them and reports the rest", () => {
    const { events, issues, unreadableUids } = series(MAX_SERIES + 1, "FREQ=WEEKLY");
    expect(events).toHaveLength(MAX_SERIES);
    expect(issues.map(({ code }) => code)).toEqual(["too_many_series"]);
    // So that a re-upload doesn't treat it as removed.
    expect(unreadableUids).toEqual([String(MAX_SERIES)]);
  });

  it("counts 1,000 semester series, but stops when a file asks for far more", () => {
    expect(series(MAX_SERIES, "FREQ=WEEKLY;COUNT=15").issues).toEqual([]);

    const { events, issues } = series(200, "FREQ=YEARLY;COUNT=9999");
    expect(events.length).toBeGreaterThan(100);
    expect(new Set(issues.map(({ code }) => code))).toEqual(new Set(["unsupported_recurrence"]));
  });
});

describe("hostile files", () => {
  // Each is close to the size limit. Quadratic work on 2 MB would take minutes, not seconds.
  const size = MAX_FILE_BYTES - 1_000;
  const inEvent = (line: string) => vcalendar(vevent("UID:1", "DTSTART:20250110T090000", line));

  it.each([
    ["one long line", inEvent(`DESCRIPTION:${"\\n".repeat(size / 2)}`)],
    ["one line of spaces", inEvent(`SUMMARY:a${" ".repeat(size)}b`)],
    ["only folds", inEvent(`DESCRIPTION:${"\n ".repeat(size / 2)}`)],
    ["only parameters", inEvent(`X${";".repeat(size)}:`)],
    ["an open quote", inEvent(`X;A="${":".repeat(size)}`)],
    ["a zone made of slashes", inEvent(`DTEND;TZID=${"/a".repeat(size / 2)}:20250110T100000`)],
    ["deep nesting", "BEGIN:VCALENDAR\n" + "BEGIN:A\n".repeat(size / 8)],
    [
      "many long COUNT rules",
      vcalendar(
        ...Array.from({ length: MAX_EVENTS }, (_, i) =>
          vevent(`UID:${i}`, "DTSTART:20250110", "RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=-1;COUNT=9999"),
        ),
      ),
    ],
    [
      "many slow COUNT rules",
      vcalendar(
        ...Array.from({ length: MAX_EVENTS }, (_, i) => {
          const days = Array.from({ length: 50 }, (_, day) => `${day + 1}MO`).join();
          const rule = `RRULE:FREQ=YEARLY;COUNT=99999;BYDAY=${days};BYSETPOS=300`;
          return vevent(`UID:${i}`, "DTSTART:20270101T100000Z", rule);
        }),
      ),
    ],
    [
      "many excluded dates",
      vcalendar(
        ...Array.from({ length: 240 }, (_, i) =>
          vevent(
            `UID:${i}`,
            "DTSTART;TZID=America/New_York:20250110T090000",
            "RRULE:FREQ=DAILY",
            `EXDATE;TZID=America/New_York:${Array(500).fill("20250110T090000").join()}`,
          ),
        ),
      ),
    ],
  ])("handles %s quickly", (_, text) => {
    const startedAt = performance.now();
    parse(text);
    expect(performance.now() - startedAt).toBeLessThan(5_000);
  }, 15_000);
});
