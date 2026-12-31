import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import {
  createTaskFromEvent,
  deleteEvent,
  listMonthEvents,
  listMonthTasks,
  listOpenTasksDueBy,
} from "@/db/queries/calendar";
import { archiveTask, createTask, updateTask, type TaskInput } from "@/db/queries/tasks";
import { calendarEvents, tasks } from "@/db/schema";
import { monthGrid, placeEvents } from "@/lib/calendar/month";

import { vevent } from "../ics/helpers";
import { testUserFactory } from "../users";
import { insertCalendar } from "./helpers";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const MARCH = monthGrid("2025-03-01");
const events = (userId: string, timeZone = "UTC") => listMonthEvents(userId, MARCH, timeZone);
const titles = async (userId: string) => (await events(userId)).map(({ title }) => title).sort();

const essay = vevent(
  "UID:essay",
  "SUMMARY:Essay",
  "DESCRIPTION:Two pages",
  "URL:https://school.example/essay",
  "DTSTART:20250310T120000Z",
);
const lecture = vevent("UID:lecture", "SUMMARY:Lecture", "DTSTART:20250106T140000Z", "RRULE:FREQ=WEEKLY");
const movedLecture = vevent(
  "UID:lecture",
  "SUMMARY:Moved lecture",
  "RECURRENCE-ID:20250310T140000Z",
  "DTSTART:20250311T140000Z",
);

const task = (extra: Partial<TaskInput>): TaskInput => ({
  title: "Task",
  descriptionMd: "",
  priority: "none",
  dueDate: null,
  dueAt: null,
  tagIds: [],
  checklist: [],
  ...extra,
});
const taskOf = async (eventId: string) =>
  (await db.select().from(tasks).where(eq(tasks.sourceEventId, eventId)))[0];

describe("open tasks due by a day", () => {
  const due = async (userId: string, day: string, timeZone = "UTC") =>
    (await listOpenTasksDueBy(userId, day, timeZone)).map(({ title }) => title);

  it("includes past due ones and leaves out later, undated, finished and archived ones", async () => {
    await createTask(userA, task({ title: "Long ago", dueDate: "2020-01-01" }));
    await createTask(userA, task({ title: "Last day", dueDate: "2025-03-10" }));
    await createTask(userA, task({ title: "Later", dueDate: "2025-03-11" }));
    await createTask(userA, task({ title: "Undated" }));
    const done = await createTask(userA, task({ title: "Done", dueDate: "2025-03-10" }));
    await db.update(tasks).set({ status: "done" }).where(eq(tasks.id, done));
    await archiveTask(userA, await createTask(userA, task({ title: "Archived", dueDate: "2025-03-10" })));

    expect(await due(userA, "2025-03-10")).toEqual(["Last day", "Long ago"]);
  });

  it("ends the last day at midnight in the user's time zone", async () => {
    // 11:30 PM on March 10 in New York.
    await createTask(userA, task({ title: "Quiz", dueAt: new Date("2025-03-11T03:30:00Z") }));

    expect(await due(userA, "2025-03-10", "America/New_York")).toEqual(["Quiz"]);
    expect(await due(userA, "2025-03-10", "UTC")).toEqual([]);
  });

  it("never returns another user's tasks", async () => {
    await createTask(userA, task({ title: "Private", dueDate: "2025-03-10" }));

    expect(await due(userB, "2025-03-10")).toEqual([]);
  });
});

describe("events of a month", () => {
  it("returns what the screen needs", async () => {
    const { idOf } = await insertCalendar(userA, [essay]);
    expect(await events(userA)).toEqual([
      expect.objectContaining({
        id: idOf("essay"),
        title: "Essay",
        description: "Two pages",
        url: "https://school.example/essay",
        startsAt: new Date("2025-03-10T12:00:00Z"),
        calendarName: "Canvas",
        colorToken: "info",
        canBecomeTask: true,
        linkedTask: null,
      }),
    ]);
  });

  it("finds events that reach into the grid and leaves out the others", async () => {
    const at = (uid: string, ...lines: string[]) => vevent(`UID:${uid}`, `SUMMARY:${uid}`, ...lines);
    await insertCalendar(userA, [
      at("all-day before", "DTSTART:20250222"),
      at("all-day into", "DTSTART:20250222", "DTEND:20250224"),
      at("timed before", "DTSTART:20250222T230000Z"),
      at("timed into", "DTSTART:20250222T230000Z", "DTEND:20250223T010000Z"),
      at("last day", "DTSTART:20250405T235900Z"),
      at("after", "DTSTART:20250406T000000Z"),
      at("all-day after", "DTSTART:20250406"),
      at("series before", "DTSTART:20240101", "RRULE:FREQ=DAILY;UNTIL=20240301"),
      at("series now", "DTSTART:20240101", "RRULE:FREQ=DAILY"),
      at("series later", "DTSTART:20250501", "RRULE:FREQ=DAILY"),
    ]);
    expect(await titles(userA)).toEqual(["all-day into", "last day", "series now", "timed into"]);
  });

  it("uses the user's time zone for the edges of the grid", async () => {
    // Still April 5 in New York.
    await insertCalendar(userA, [vevent("UID:late", "DTSTART:20250406T030000Z")]);
    expect(await events(userA, "UTC")).toHaveLength(0);
    expect(await events(userA, "America/New_York")).toHaveLength(1);
  });

  it("shows a changed occurrence once, also after it is deleted", async () => {
    const { idOf } = await insertCalendar(userA, [lecture, movedLecture]);
    const days = async () =>
      placeEvents(await events(userA), MARCH, "UTC")
        .map(({ firstDay }) => firstDay)
        .filter((day) => day >= "2025-03-09" && day <= "2025-03-15");
    expect(await days()).toEqual(["2025-03-11"]);

    await deleteEvent(userA, idOf("lecture", "2025-03-10T14:00:00.000Z"));
    expect(await days()).toEqual([]);
  });

  it("leaves out calendars that are switched off", async () => {
    await insertCalendar(userA, [essay], { isVisible: false });
    await insertCalendar(userA, [vevent("UID:quiz", "SUMMARY:Quiz", "DTSTART:20250310")]);
    expect(await titles(userA)).toEqual(["Quiz"]);
  });

  it("gives each event its own calendar and its own task", async () => {
    const other = vevent("UID:quiz", "SUMMARY:Quiz", "DTSTART:20250312");
    const [first, second] = [
      await insertCalendar(userA, [essay, vevent("UID:lab", "SUMMARY:Lab", "DTSTART:20250313")]),
      await insertCalendar(userA, [other], { name: "Biology" }),
    ];
    // User B has the same, or the rows of both could get mixed up unnoticed.
    await insertCalendar(userB, [essay, other], { name: "Private" });
    const ids = [first.idOf("essay"), second.idOf("quiz")];
    for (const id of ids) {
      await createTaskFromEvent(userA, id);
      await updateTask(userA, (await taskOf(id)).id, task({ dueDate: "2025-05-01" }));
    }
    const found = (await events(userA)).map(({ title, calendarName, linkedTask }) => [title, calendarName, linkedTask?.id]);
    expect(found.sort()).toEqual([
      ["Essay", "Canvas", (await taskOf(ids[0])).id],
      ["Lab", "Canvas", undefined],
      ["Quiz", "Biology", (await taskOf(ids[1])).id],
    ]);
  });
});

it("copies the address of an event into its task only if the description doesn't have it", async () => {
  const about = async (uid: string, description: string) => {
    const { idOf } = await insertCalendar(userA, [
      vevent(`UID:${uid}`, "SUMMARY:Quiz", "DTSTART:20250312", "URL:https://school.example/quiz/1", description),
    ]);
    await createTaskFromEvent(userA, idOf(uid));
    return (await taskOf(idOf(uid))).descriptionMd;
  };
  const address = "https://school.example/quiz/1";
  expect(await about("both", `DESCRIPTION:Quiz: ${address}.`)).toBe(`Quiz: ${address}.`);
  // Another address that only starts the same.
  expect(await about("longer", `DESCRIPTION:${address}2`)).toBe(`${address}2\n\n${address}`);
  expect(await about("none", "DESCRIPTION:Bring a pen")).toBe(`Bring a pen\n\n${address}`);
});

describe("the hide rule", () => {
  it("hides an event only while its task is on the board with the same deadline", async () => {
    const { idOf } = await insertCalendar(userA, [essay]);
    const eventId = idOf("essay");
    expect(await createTaskFromEvent(userA, eventId)).toBe("created");
    const { id } = await taskOf(eventId);
    expect(await titles(userA)).toEqual([]);
    expect(await listMonthTasks(userA, MARCH, "UTC")).toMatchObject([{ id, title: "Essay" }]);

    await updateTask(userA, id, task({ title: "No date" }));
    expect((await events(userA))[0].linkedTask).toEqual({ id, isArchived: false });

    // The student's own date. The event still shows the original deadline.
    await updateTask(userA, id, task({ dueDate: "2025-04-20" }));
    expect((await events(userA))[0].linkedTask).toEqual({ id, isArchived: false });

    // The same day as the event, but not its time.
    await updateTask(userA, id, task({ dueDate: "2025-03-10" }));
    expect(await titles(userA)).toEqual(["Essay"]);

    await updateTask(userA, id, task({ dueAt: new Date("2025-03-10T12:00:00Z") }));
    expect(await titles(userA)).toEqual([]);

    await archiveTask(userA, id);
    expect((await events(userA))[0].linkedTask).toEqual({ id, isArchived: true });
    expect(await listMonthTasks(userA, MARCH, "UTC")).toEqual([]);
  });
});

it("hides an all-day event while its task is due that day", async () => {
  const { idOf } = await insertCalendar(userA, [vevent("UID:day", "SUMMARY:Day", "DTSTART:20250312")]);
  await createTaskFromEvent(userA, idOf("day"));
  expect(await titles(userA)).toEqual([]);
  await updateTask(userA, (await taskOf(idOf("day"))).id, task({ dueDate: "2025-03-13" }));
  expect(await titles(userA)).toEqual(["Day"]);
});

describe("making a task from an event", () => {
  it("copies the details and the date", async () => {
    const { idOf } = await insertCalendar(userA, [essay, vevent("UID:day", "DTSTART:20250312")]);
    await createTaskFromEvent(userA, idOf("essay"));
    expect(await taskOf(idOf("essay"))).toMatchObject({
      userId: userA,
      title: "Essay",
      descriptionMd: "Two pages\n\nhttps://school.example/essay",
      status: "todo",
      dueAt: new Date("2025-03-10T12:00:00Z"),
      dueDate: null,
    });
    await createTaskFromEvent(userA, idOf("day"));
    expect(await taskOf(idOf("day"))).toMatchObject({ dueAt: null, dueDate: "2025-03-12" });
  });

  it("makes one task when it is asked twice at once", async () => {
    const { idOf } = await insertCalendar(userA, [essay]);
    const results = await Promise.all([1, 2, 3].map(() => createTaskFromEvent(userA, idOf("essay"))));
    expect(results.sort()).toEqual(["created", "exists", "exists"]);
  });

  it("refuses series, changed occurrences and deleted events", async () => {
    const { idOf } = await insertCalendar(userA, [lecture, movedLecture, essay]);
    await deleteEvent(userA, idOf("essay"));
    for (const id of [idOf("lecture"), idOf("lecture", "2025-03-10T14:00:00.000Z"), idOf("essay")]) {
      expect(await createTaskFromEvent(userA, id)).toBe("unavailable");
    }
    expect((await events(userA)).map(({ canBecomeTask }) => canBecomeTask)).toEqual([false, false]);
  });

  it("shortens a long title to what a task allows", async () => {
    const long = vevent("UID:long", `SUMMARY:${"a".repeat(400)}`, "DTSTART:20250310");
    const { idOf } = await insertCalendar(userA, [long]);
    await createTaskFromEvent(userA, idOf("long"));
    expect((await taskOf(idOf("long"))).title).toHaveLength(200);
  });
});

describe("deleting an event", () => {
  it("hides a series with its changed occurrences, and keeps the rows", async () => {
    const { idOf } = await insertCalendar(userA, [lecture, movedLecture, essay]);
    expect(await deleteEvent(userA, idOf("lecture"))).toBe(true);
    expect(await titles(userA)).toEqual(["Essay"]);
    expect(
      await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userA)),
    ).toHaveLength(3);
    expect(await deleteEvent(userA, idOf("lecture"))).toBe(false);
  });
});

describe("tasks of a month", () => {
  it("returns tasks due on the visible days, those without a time first", async () => {
    await createTask(userA, task({ title: "noon", dueAt: new Date("2025-03-10T12:00:00Z") }));
    await createTask(userA, task({ title: "day", dueDate: "2025-04-05" }));
    await createTask(userA, task({ title: "day before", dueDate: "2025-02-22" }));
    await createTask(userA, task({ title: "day after", dueDate: "2025-04-06" }));
    await createTask(userA, task({ title: "time before", dueAt: new Date("2025-02-22T23:59:00Z") }));
    await createTask(userA, task({ title: "time after", dueAt: new Date("2025-04-06T00:00:00Z") }));
    await createTask(userA, task({ title: "undated" }));
    const found = await listMonthTasks(userA, MARCH, "UTC");
    expect(found.map(({ title }) => title)).toEqual(["day", "noon"]);
  });
});

describe("tenant isolation", () => {
  it("gives User B no way to read or change User A's calendar", async () => {
    const { idOf } = await insertCalendar(userA, [essay, lecture]);
    await createTask(userA, task({ dueDate: "2025-03-10" }));
    const before = await events(userA);

    expect(await events(userB)).toEqual([]);
    expect(await listMonthTasks(userB, MARCH, "UTC")).toEqual([]);
    expect(await createTaskFromEvent(userB, idOf("essay"))).toBe("unavailable");
    expect(await deleteEvent(userB, idOf("essay"))).toBe(false);

    expect(await events(userA)).toEqual(before);
    expect(await taskOf(idOf("essay"))).toBeUndefined();
  });
});
