import { describe, expect, it } from "vitest";

import { toDate, toDayNumber } from "@/lib/calendar/days";
import { compileRule, lastCountedDay } from "@/lib/calendar/repeat-rule";

/** The first `count` dates of a series, the start included. */
function dates(rule: string, start: string, count: number): string[] {
  const startDay = toDayNumber(start);
  const isOccurrence = compileRule(rule, startDay);
  const found = [start];
  for (let day = startDay + 1; found.length < count && day < startDay + 40_000; day++) {
    if (isOccurrence(day)) found.push(toDate(day));
  }
  return found;
}

// The expected dates come from the examples in RFC 5545 section 3.8.5.3, unless noted.
describe("repeat rules", () => {
  it.each([
    ["FREQ=DAILY;INTERVAL=10", "1997-09-02", ["1997-09-12", "1997-09-22", "1997-10-02"]],
    ["FREQ=DAILY;BYMONTH=1", "1998-01-30", ["1998-01-31", "1999-01-01", "1999-01-02"]],
    ["FREQ=WEEKLY", "1997-09-02", ["1997-09-09", "1997-09-16", "1997-09-23"]],
    ["FREQ=WEEKLY;BYDAY=TU,TH", "1997-09-02", ["1997-09-04", "1997-09-09", "1997-09-11"]],
    ["FREQ=WEEKLY;INTERVAL=2;WKST=SU;BYDAY=MO,WE,FR", "1997-09-01", ["1997-09-03", "1997-09-05", "1997-09-15"]],
    // The first day of the week decides which weeks are skipped.
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=MO", "1997-08-05", ["1997-08-10", "1997-08-19", "1997-08-24"]],
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,SU;WKST=SU", "1997-08-05", ["1997-08-17", "1997-08-19", "1997-08-31"]],
    ["FREQ=MONTHLY;BYDAY=1FR", "1997-09-05", ["1997-10-03", "1997-11-07", "1997-12-05"]],
    ["FREQ=MONTHLY;INTERVAL=2;BYDAY=1SU,-1SU", "1997-09-07", ["1997-09-28", "1997-11-02", "1997-11-30"]],
    ["FREQ=MONTHLY;BYDAY=-2MO", "1997-09-22", ["1997-10-20", "1997-11-17", "1997-12-22"]],
    ["FREQ=MONTHLY;BYMONTHDAY=-3", "1997-09-28", ["1997-10-29", "1997-11-28", "1997-12-29"]],
    ["FREQ=MONTHLY;BYMONTHDAY=1,-1", "1997-09-30", ["1997-10-01", "1997-10-31", "1997-11-01"]],
    ["FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13", "1998-02-13", ["1998-03-13", "1998-11-13", "1999-08-13"]],
    ["FREQ=MONTHLY;BYDAY=TU,WE,TH;BYSETPOS=3", "1997-09-04", ["1997-10-07", "1997-11-06"]],
    ["FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-2", "1997-09-29", ["1997-10-30", "1997-11-27", "1997-12-30"]],
    ["FREQ=YEARLY;BYMONTH=6,7", "1997-06-10", ["1997-07-10", "1998-06-10", "1998-07-10"]],
    ["FREQ=YEARLY;INTERVAL=3;BYYEARDAY=1,100,200", "1997-01-01", ["1997-04-10", "1997-07-19", "2000-01-01"]],
    ["FREQ=YEARLY;BYDAY=20MO", "1997-05-19", ["1998-05-18", "1999-05-17"]],
    ["FREQ=YEARLY;BYWEEKNO=20;BYDAY=MO", "1997-05-12", ["1998-05-11", "1999-05-17"]],
    ["FREQ=YEARLY;BYMONTH=3;BYDAY=TH", "1997-03-13", ["1997-03-20", "1997-03-27", "1998-03-05"]],
    ["FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8", "1996-11-05", ["2000-11-07", "2004-11-02"]],
    // Not in the RFC: dates that some months and years don't have are left out.
    ["FREQ=MONTHLY", "2025-01-31", ["2025-03-31", "2025-05-31"]],
    ["FREQ=YEARLY", "2024-02-29", ["2028-02-29"]],
    ["FREQ=YEARLY;BYYEARDAY=-1", "2024-12-31", ["2025-12-31"]],
    // Week 1 of 2026 begins on December 29, 2025.
    ["FREQ=YEARLY;BYWEEKNO=1;BYDAY=MO", "2024-12-30", ["2025-12-29", "2027-01-04"]],
  ])("%s", (rule, start, expected) => {
    expect(dates(rule, start, expected.length + 1).slice(1)).toEqual(expected);
  });
});

describe("the end of a counted series", () => {
  const last = (rule: string, start: string) => {
    const day = lastCountedDay(rule, toDayNumber(start));
    return day === null ? null : toDate(day);
  };

  it("counts the start as the first occurrence", () => {
    expect(last("FREQ=DAILY;COUNT=10", "1997-09-02")).toBe("1997-09-11");
    expect(last("FREQ=DAILY;COUNT=1", "1997-09-02")).toBe("1997-09-02");
    expect(last("FREQ=WEEKLY;COUNT=8;INTERVAL=2;WKST=SU;BYDAY=TU,TH", "1997-09-02")).toBe("1997-10-16");
  });

  it("is unknown without COUNT, or when it is more than ten years away", () => {
    expect(last("FREQ=DAILY", "1997-09-02")).toBeNull();
    expect(last("FREQ=YEARLY;COUNT=10", "1997-09-02")).toBe("2006-09-02");
    expect(last("FREQ=YEARLY;COUNT=12", "1997-09-02")).toBeNull();
    // February 30 never comes.
    expect(last("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30;COUNT=2", "1997-02-01")).toBeNull();
  });
});
