import { describe, expect, it } from "vitest";

import { compareIcsEvents, type ExistingIcsEvent } from "@/lib/ics/compare";
import type { IcsEvent } from "@/lib/ics/types";

import { parseOk, vcalendar, vevent } from "./helpers";

const NOW = new Date("2025-03-01T12:00:00Z");

/** Rows as the database would return them after importing these events. */
const imported = (...events: string[]): ExistingIcsEvent[] =>
  parseOk(vcalendar(...events)).events.map((event) => ({
    // A copy, as after a round trip through Postgres, so no Date objects are shared.
    ...structuredClone(event),
    id: `${event.icsUid}/${event.recurrenceId}`,
    deletedAt: null,
  }));

/** Compares and returns only event ids, leaving out empty groups. */
function compare(existing: ExistingIcsEvent[], ...file: string[]) {
  const result = compareIcsEvents(existing, parseOk(vcalendar(...file)), NOW);
  const uids = (events: IcsEvent[]) => events.map((event) => event.icsUid);
  const groups = {
    added: uids(result.added),
    changed: uids(result.changed.map(({ before }) => before)),
    unchanged: uids(result.unchanged),
    stillDeleted: uids(result.stillDeleted.map(({ after }) => after)),
    removed: uids(result.removed),
    kept: uids(result.kept),
  };
  return Object.fromEntries(Object.entries(groups).filter(([, group]) => group.length > 0));
}

const one = (uid: string, date: string, ...rest: string[]) =>
  vevent(`UID:${uid}`, `DTSTART:${date}`, ...rest);
const weekly = (uid: string, ...rest: string[]) =>
  one(uid, "20250106T140000Z", "RRULE:FREQ=WEEKLY", ...rest);
const moved = (uid: string, occurrence: string, to = "20250320T150000Z") =>
  vevent(`UID:${uid}`, `RECURRENCE-ID:${occurrence}`, `DTSTART:${to}`);

describe("matching", () => {
  it("adds, changes, removes and leaves events alone", () => {
    const existing = imported(
      one("same", "20250310T120000Z"),
      one("moves", "20250311T120000Z"),
      one("gone", "20250312T120000Z"),
    );
    expect(
      compare(
        existing,
        one("new", "20250313T120000Z"),
        one("moves", "20250314T120000Z"),
        one("same", "20250310T120000Z"),
      ),
    ).toEqual({ added: ["new"], changed: ["moves"], unchanged: ["same"], removed: ["gone"] });
  });

  it("returns both versions of a changed event", () => {
    const existing = imported(one("1", "20250310T120000Z"));
    const file = parseOk(vcalendar(one("1", "20250311")));
    const [change] = compareIcsEvents(existing, file, NOW).changed;
    expect(change.before).toBe(existing[0]);
    expect(change.after).toMatchObject({ isAllDay: true, startDate: "2025-03-11" });
  });

  it.each([
    ["title", "SUMMARY:New"],
    ["description", "DESCRIPTION:New"],
    ["url", "URL:https://x.example"],
    ["end", "DTEND:20250310T130000Z"],
    ["rule", "RRULE:FREQ=DAILY"],
  ])("notices a new %s", (_, line) => {
    const existing = imported(one("1", "20250310T120000Z"));
    expect(compare(existing, one("1", "20250310T120000Z", line))).toEqual({ changed: ["1"] });
  });

  it("notices a different time zone or a newly excluded date", () => {
    const existing = imported(weekly("1"));
    expect(compare(existing, weekly("1", "EXDATE:20250310T140000Z"))).toEqual({ changed: ["1"] });
    // The same instant, but a series in this zone shifts with daylight saving time.
    const inNewYork = vevent(
      "UID:1",
      "DTSTART;TZID=America/New_York:20250106T090000",
      "RRULE:FREQ=WEEKLY",
    );
    expect(compare(existing, inNewYork)).toEqual({ changed: ["1"] });
  });

  it("matches a changed occurrence separately from its series", () => {
    const existing = imported(weekly("1"), moved("1", "20250310T140000Z"));
    const file = parseOk(vcalendar(weekly("1"), moved("1", "20250317T140000Z")));
    const result = compareIcsEvents(existing, file, NOW);
    expect(result.unchanged.map((event) => event.recurrenceId)).toEqual([""]);
    expect(result.added.map((event) => event.recurrenceId)).toEqual(["2025-03-17T14:00:00.000Z"]);
    expect(result.removed.map((event) => event.recurrenceId)).toEqual(["2025-03-10T14:00:00.000Z"]);
  });
});

describe("events the user deleted", () => {
  const deleted = imported(one("1", "20250310T120000Z")).map((event) => ({
    ...event,
    deletedAt: NOW,
  }));

  it("does not bring one back, even if it changed", () => {
    expect(compare(deleted, one("1", "20250310T120000Z"))).toEqual({ stillDeleted: ["1"] });
    expect(compare(deleted, one("1", "20250315T120000Z"))).toEqual({ stillDeleted: ["1"] });
  });

  it("does not bring back part of a deleted series through its changed occurrences", () => {
    const existing = imported(weekly("1"), moved("1", "20250310T140000Z"));
    existing[0].deletedAt = NOW;
    const file = [weekly("1"), moved("1", "20250310T140000Z"), moved("1", "20250317T140000Z")];
    expect(compare(existing, ...file)).toEqual({ stillDeleted: ["1", "1", "1"] });
  });

  it("does not report one as removed", () => {
    expect(compare(deleted)).toEqual({});
  });
});

describe("events missing from the file", () => {
  it("keeps an event that is in the file but unreadable, with its changed occurrences", () => {
    const existing = imported(weekly("1"), moved("1", "20250310T140000Z"));
    expect(compare(existing, vevent("UID:1", "DTSTART:broken"))).toEqual({ kept: ["1", "1"] });
  });

  it("keeps past events from before the file starts, and removes later ones", () => {
    const existing = imported(
      one("january", "20250115T120000Z"),
      one("february", "20250215T120000Z"),
      one("april", "20250415T120000Z"),
    );
    // The file starts on February 1, so it should have had the February event.
    expect(compare(existing, one("first", "20250201T120000Z"))).toEqual({
      added: ["first"],
      removed: ["february", "april"],
      kept: ["january"],
    });
  });

  it("removes a future event even if it is before everything in the file", () => {
    const existing = imported(one("next-week", "20250308T120000Z"));
    expect(compare(existing, one("later", "20250401"))).toEqual({
      added: ["later"],
      removed: ["next-week"],
    });
  });

  it("does not let an old series hide where the file starts", () => {
    const existing = imported(one("january", "20250115T120000Z"));
    const oldSeries = one("series", "20240101T120000Z", "RRULE:FREQ=WEEKLY");
    expect(compare(existing, oldSeries, one("first", "20250201"))).toMatchObject({
      kept: ["january"],
    });
  });

  it("keeps a finished series with its changed occurrences, and removes an ongoing one", () => {
    const finished = one("finished", "20240901T140000Z", "RRULE:FREQ=WEEKLY;UNTIL=20241215");
    const existing = imported(
      finished,
      weekly("ongoing"),
      moved("finished", "20240908T140000Z", "20240909T140000Z"),
      moved("ongoing", "20250113T140000Z"),
    );
    expect(compare(existing)).toEqual({
      removed: ["ongoing", "ongoing"],
      kept: ["finished", "finished"],
    });
  });

  it("removes a finished series that had an occurrence moved into the future", () => {
    const finished = one("1", "20240901T140000Z", "RRULE:FREQ=WEEKLY;UNTIL=20241215");
    // moved() puts it on March 20, after NOW.
    const existing = imported(finished, moved("1", "20240908T140000Z"));
    expect(compare(existing)).toEqual({ removed: ["1", "1"] });
  });

  it("does not treat a series as finished while its last occurrence is running", () => {
    // NOW is noon on March 1, and the last occurrence started on February 28.
    const overnight = (end: string) =>
      imported(
        one("1", "20250201T230000Z", `DTEND:20250202T${end}Z`, "RRULE:FREQ=DAILY;UNTIL=20250228T230000Z"),
      );
    expect(compare(overnight("150000"))).toEqual({ removed: ["1"] });
    expect(compare(overnight("110000"))).toEqual({ kept: ["1"] });
    const allDay = (until: string) => imported(one("1", "20250201", `RRULE:FREQ=DAILY;UNTIL=${until}`));
    expect(compare(allDay("20250301"))).toEqual({ removed: ["1"] });
    expect(compare(allDay("20250228"))).toEqual({ kept: ["1"] });
  });
});
