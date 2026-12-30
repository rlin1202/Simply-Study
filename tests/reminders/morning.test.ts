import { describe, expect, it } from "vitest";

import type { CalendarTask } from "@/db/queries/calendar";
import { describeMorning, MAX_LISTED, morningIn } from "@/lib/reminders/morning";

const NEW_YORK = "America/New_York";

describe("morningIn", () => {
  it.each([
    ["2027-03-10T11:59:59Z", null],
    ["2027-03-10T12:00:00Z", "2027-03-10"],
    ["2027-03-10T15:59:59Z", "2027-03-10"],
    ["2027-03-10T16:00:00Z", null],
  ])("is from 7 to 11 AM on the student's clock: %s", (now, day) => {
    expect(morningIn(NEW_YORK, new Date(now))?.day ?? null).toBe(day);
  });

  it("names the student's day, which can be another one than in UTC", () => {
    expect(morningIn("Asia/Tokyo", new Date("2027-03-10T22:30:00Z"))?.day).toBe("2027-03-11");
  });

  it("starts at 7 AM on both sides of a clock change", () => {
    // The clocks went forward on March 14, so this night was 23 hours from 7 to 7.
    expect(morningIn(NEW_YORK, new Date("2027-03-14T12:00:00Z"))).toEqual({
      day: "2027-03-14",
      dayBefore: "2027-03-13",
      lastDay: "2027-03-16",
      since: new Date("2027-03-13T12:00:00Z"),
      start: new Date("2027-03-14T11:00:00Z"),
      end: new Date("2027-03-17T04:00:00Z"),
    });
  });
});

describe("describeMorning", () => {
  const morning = morningIn(NEW_YORK, new Date("2027-03-10T13:00:00Z"))!;
  const task = (title: string, due: { dueDate?: string; dueAt?: string }): CalendarTask => ({
    id: title,
    title,
    status: "todo",
    dueDate: due.dueDate ?? null,
    dueAt: due.dueAt ? new Date(due.dueAt) : null,
  });
  const describe_ = (...tasks: CalendarTask[]) => describeMorning(tasks, morning, NEW_YORK);

  it("sorts tasks into today, the next days and late", () => {
    expect(
      describe_(
        task("Reading", { dueDate: "2027-03-09" }),
        task("Quiz", { dueAt: "2027-03-10T06:00:00Z" }),
        task("Essay", { dueDate: "2027-03-10" }),
        task("Lab", { dueAt: "2027-03-10T21:00:00Z" }),
        // 11:59 PM on Friday in New York is Saturday in UTC.
        task("Project", { dueAt: "2027-03-13T04:59:00Z" }),
      ),
    ).toEqual({
      subject: "2 tasks due today",
      heading: "Wednesday, March 10",
      lists: [
        { title: "Due today", items: ["Essay", "Lab (4:00 PM)"] },
        { title: "Due in the next two days", items: ["Project (Friday, 11:59 PM)"] },
        { title: "Past due since yesterday", items: ["Reading", "Quiz (1:00 AM)"] },
      ],
    });
  });

  it("has a subject for each kind of morning", () => {
    expect(describe_(task("A", { dueDate: "2027-03-10" })).subject).toBe("1 task due today");
    expect(describe_(task("A", { dueDate: "2027-03-12" })).subject).toBe("1 task due soon");
    expect(describe_(task("A", { dueDate: "2027-03-09" })).subject).toBe("1 task past due");
  });

  it("counts what doesn't fit", () => {
    const many = Array.from({ length: MAX_LISTED + 3 }, (_, i) => task(`T${i}`, { dueDate: "2027-03-10" }));
    const [{ items }] = describe_(...many).lists;
    expect(items).toHaveLength(MAX_LISTED + 1);
    expect(items.at(-1)).toBe("And 3 more");
  });
});
