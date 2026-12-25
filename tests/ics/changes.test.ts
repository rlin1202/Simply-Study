import { describe, expect, it } from "vitest";

import { groupChanges } from "@/lib/ics/changes";
import { compareIcsEvents, type ExistingIcsEvent } from "@/lib/ics/compare";

import { parseOk, vcalendar, vevent } from "./helpers";

const NOW = new Date("2025-03-01T00:00:00Z");
const series = vevent("UID:1", "SUMMARY:Lecture", "DTSTART:20250303T140000Z", "RRULE:FREQ=WEEKLY");
const occurrence = (date: string, title = "Moved") =>
  vevent("UID:1", `SUMMARY:${title}`, `RECURRENCE-ID:${date}`, "DTSTART:20250320T150000Z");

/** Compares two versions of a file, and returns each row as "kind title saved/removed". */
function rows(before: string[], after: string[], deleted = (event: ExistingIcsEvent) => !event) {
  const existing = parseOk(vcalendar(...before)).events.map((event) => {
    const row: ExistingIcsEvent = { ...event, id: event.recurrenceId, deletedAt: null };
    return deleted(row) ? { ...row, deletedAt: NOW } : row;
  });
  const comparison = compareIcsEvents(existing, parseOk(vcalendar(...after)), NOW);
  return groupChanges(comparison).map(
    ({ kind, event, saved, removed }) => `${kind} ${event.title} ${saved.length}/${removed.length}`,
  );
}

describe("checklist rows", () => {
  it("shows a series and its changed occurrences as one row", () => {
    const both = [occurrence("20250310T140000Z"), series];
    expect(rows([], both)).toEqual(["new Lecture 2/0"]);
    expect(rows(both, [])).toEqual(["removed Lecture 0/2"]);
    expect(rows(both, both)).toEqual([]);
  });

  it("calls a new or undone occurrence a change to its series", () => {
    expect(rows([series], [series, occurrence("20250310T140000Z")])).toEqual(["changed Moved 1/0"]);
    expect(rows([series, occurrence("20250310T140000Z")], [series])).toEqual(["changed Moved 0/1"]);
  });

  it("treats an occurrence without its series like a normal event", () => {
    const alone = occurrence("20250310T140000Z");
    expect(rows([], [alone])).toEqual(["new Moved 1/0"]);
    expect(rows([alone], [])).toEqual(["removed Moved 0/1"]);
  });

  it("offers a deleted occurrence apart from the changes to its series", () => {
    const renamed = series.replace("Lecture", "Seminar");
    const changed = occurrence("20250310T140000Z");
    expect(rows([series, changed], [renamed, changed], (event) => event.recurrenceId !== "")).toEqual([
      "changed Seminar 1/0",
      "deleted Moved 1/0",
    ]);
  });
});
