import { readdirSync, readFileSync } from "node:fs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createEventAction,
  createTaskFromEventAction,
  deleteEventAction,
  updateEventAction,
} from "@/app/(app)/calendar/actions";
import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { createTaskFromEvent, deleteEvent, listMonthEvents } from "@/db/queries/calendar";
import { deleteCalendar, importNewCalendar, updateCalendar } from "@/db/queries/calendar-import";
import { getOwnEvent } from "@/db/queries/own-events";
import { archiveTask } from "@/db/queries/tasks";
import { calendarEvents, tasks } from "@/db/schema";
import { monthGrid, placeEvents, type DayRange } from "@/lib/calendar/month";
import { MAX_PER_USER } from "@/lib/storage-limits";

import { collide } from "../db/race";
import { parseOk, vcalendar, vevent } from "../ics/helpers";
import { testUserFactory } from "../users";

// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  requireUserId: async () => session.userId,
}));
// refresh() only works inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));

const createUser = testUserFactory();
const NEW_YORK = "America/New_York";
const MARCH = monthGrid("2027-03-10");
const NOW = new Date("2027-03-01T00:00Z");
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

/** Every Wednesday at 2 PM in New York. The clocks go forward on March 14, 2027. */
const LAB = "DTSTART;TZID=America/New_York:20270303T140000";
const lab = (start = LAB, ...lines: string[]) =>
  vevent("UID:lab", "SUMMARY:Lab", start, "DURATION:PT1H", "RRULE:FREQ=WEEKLY;COUNT=5", ...lines);
const movedLab = (key: string, start: string) => vevent("UID:lab", "SUMMARY:Lab", `RECURRENCE-ID:${key}`, start, "DURATION:PT1H");
const THE_3RD = "2027-03-03T19:00:00.000Z";
const THE_10TH = "2027-03-10T19:00:00.000Z";
const THE_17TH = "2027-03-17T18:00:00.000Z";

const upload = async (...events: string[]) =>
  (await importNewCalendar(userA, { name: "Canvas", colorToken: "info" }, parseOk(vcalendar(...events)).events))!;
const reupload = (calendarId: string, ...events: string[]) =>
  updateCalendar(userA, calendarId, parseOk(vcalendar(...events)), { update: new Set(["lab", "day"]), restore: new Set() }, NOW);
const seriesOf = async (userId = userA) =>
  (await db.select().from(calendarEvents).where(and(eq(calendarEvents.userId, userId), isNull(calendarEvents.masterEventId))))[0].id;
const changedOf = async () =>
  (await db.select().from(calendarEvents).where(and(eq(calendarEvents.userId, userA), sql`${calendarEvents.recurrenceId} <> ''`)))[0];

/** What the calendar shows, such as "2027-03-10" or "2027-03-17 in tasks". */
async function shown(range: DayRange = MARCH, timeZone = NEW_YORK) {
  const events = await listMonthEvents(userA, range, timeZone);
  const own = new Map(events.map(({ id, linkedTask }) => [id, linkedTask]));
  return placeEvents(events, range, timeZone).map(({ firstDay, eventId, linkedTask = own.get(eventId) }) =>
    linkedTask ? `${firstDay} ${linkedTask.isArchived ? "archived" : "in tasks"}` : firstDay,
  );
}
const WEDNESDAYS = ["2027-03-03", "2027-03-10", "2027-03-17", "2027-03-24", "2027-03-31"];
const without = (...days: string[]) => WEDNESDAYS.filter((day) => !days.includes(day));
/** When the tasks are due, by date of the event. */
async function dues() {
  const rows = await db.select().from(tasks).where(eq(tasks.userId, userA)).orderBy(tasks.dueAt, tasks.dueDate);
  return rows.map(({ dueAt, dueDate }) => dueAt?.toISOString() ?? dueDate);
}
const links = async () =>
  (await db.select().from(tasks).where(eq(tasks.userId, userA)).orderBy(tasks.sourceOccurrenceKey)).map(
    ({ sourceEventId, sourceOccurrenceKey }) => (sourceEventId === null ? null : sourceOccurrenceKey),
  );

/** The same class, made in the app. */
const values = {
  title: "Lab",
  description: "",
  url: "",
  timeZone: NEW_YORK,
  isAllDay: false,
  startDay: "2027-03-03",
  startTime: "14:00",
  endDay: "2027-03-03",
  endTime: "15:00",
  repeat: { kind: "weekly", days: ["WE"], until: "2027-03-31" },
};
const once = { kind: "none", days: [], until: "" };
async function addOwn(extra: object = {}) {
  expect(await createEventAction({ ...values, ...extra })).toMatchObject({ ok: true });
  return seriesOf();
}
const edit = async (id: string, change: object, key?: string) =>
  updateEventAction(id, { ...values, ...change }, (await getOwnEvent(userA, id, key))!.version, key ?? null);

describe("a task from one date", () => {
  it("takes the place of that date of an imported series, and of no other", async () => {
    await upload(lab());
    const id = await seriesOf();
    expect(await createTaskFromEventAction(id, THE_10TH)).toMatchObject({ ok: true });
    expect(await createTaskFromEventAction(id, THE_17TH)).toMatchObject({ ok: true });
    // The same time on the clock, although the clocks changed in between.
    expect(await dues()).toEqual([THE_10TH, THE_17TH]);
    expect(await shown()).toEqual(without("2027-03-10", "2027-03-17"));
    // As in "Upcoming" and on Home, which look at fewer days.
    expect(await shown({ from: "2027-03-17", to: "2027-03-24" })).toEqual(["2027-03-24"]);
  });

  it("shows the date again once the task is due at another time, and says so if it is archived", async () => {
    await upload(lab());
    await createTaskFromEvent(userA, await seriesOf(), THE_10TH);
    const [{ id }] = await db.select().from(tasks).where(eq(tasks.userId, userA));
    await db.update(tasks).set({ dueAt: new Date(THE_17TH) }).where(eq(tasks.id, id));
    expect(await shown()).toEqual(["2027-03-03", "2027-03-10 in tasks", ...WEDNESDAYS.slice(2)]);
    await db.update(tasks).set({ dueAt: new Date(THE_10TH) }).where(eq(tasks.id, id));
    await archiveTask(userA, id);
    expect(await shown()).toEqual(["2027-03-03", "2027-03-10 archived", ...WEDNESDAYS.slice(2)]);
  });

  it("stays beside an own date, which has an end that a task doesn't have", async () => {
    await createTaskFromEvent(userA, await addOwn(), THE_10TH);
    expect(await shown()).toEqual(["2027-03-03", "2027-03-10 in tasks", ...WEDNESDAYS.slice(2)]);
  });

  it("works for whole days, and for a student far away from the event", async () => {
    await upload(vevent("UID:day", "SUMMARY:Day", "DTSTART;VALUE=DATE:20270301", "DTEND;VALUE=DATE:20270303", "RRULE:FREQ=WEEKLY;COUNT=3"));
    await createTaskFromEvent(userA, await seriesOf(), "2027-03-08");
    expect(await dues()).toEqual(["2027-03-08"]);
    expect(await shown()).toEqual(["2027-03-01", "2027-03-15"]);
    // The date is long over, but still reaches into these days.
    expect(await shown({ from: "2027-03-09", to: "2027-03-09" })).toEqual([]);
    await deleteEvent(userA, await seriesOf());

    await upload(vevent("UID:lab", "SUMMARY:Lab", "DTSTART;TZID=Pacific/Kiritimati:20270310T010000", "RRULE:FREQ=DAILY;COUNT=3"));
    const [{ id }] = await listMonthEvents(userA, MARCH, "Pacific/Pago_Pago");
    await createTaskFromEvent(userA, id, "2027-03-10T11:00:00.000Z");
    expect(await shown(MARCH, "Pacific/Pago_Pago")).toEqual(["2027-03-09", "2027-03-11"]);
    expect(await shown({ from: "2027-03-10", to: "2027-03-10" }, "Pacific/Pago_Pago")).toEqual([]);
  });

  it("keeps its place in the night when the clocks go back and an hour comes twice", async () => {
    await upload(vevent("UID:lab", "SUMMARY:Night shift", "DTSTART;TZID=America/New_York:20271106T013000", "RRULE:FREQ=DAILY;COUNT=3"));
    const id = await seriesOf();
    for (const key of ["2027-11-06T05:30:00.000Z", "2027-11-07T05:30:00.000Z"]) {
      expect(await createTaskFromEvent(userA, id, key)).toBe("created");
    }
    // The second 1:30 of that night is not a date of the series.
    expect(await createTaskFromEvent(userA, id, "2027-11-07T06:30:00.000Z")).toBe("unavailable");
    expect(await shown(monthGrid("2027-11-07"))).toEqual(["2027-11-08"]);
  });

  it("belongs to the series also if it is made from a changed date", async () => {
    const calendarId = await upload(lab(), movedLab("20270310T190000Z", "DTSTART:20270311T150000Z"));
    const changed = await changedOf();
    expect(await createTaskFromEventAction(changed.id)).toMatchObject({ ok: true });
    expect(await links()).toEqual([THE_10TH]);
    expect(await dues()).toEqual(["2027-03-11T15:00:00.000Z"]);
    expect(await shown()).toEqual(without("2027-03-10"));
    // The school takes the change back. The task goes back too, and stands for the date again.
    await reupload(calendarId, lab());
    expect(await dues()).toEqual([THE_10TH]);
    expect(await shown()).toEqual(without("2027-03-10"));
  });

  it("is for one changed date, and not for the other ones", async () => {
    const id = await addOwn();
    for (const key of [THE_10TH, THE_17TH]) await edit(id, { title: "Exam", startDay: key.slice(0, 10), endDay: key.slice(0, 10), startTime: "08:00", endTime: "09:00", repeat: undefined }, key);
    const dates = await db.select().from(calendarEvents).where(eq(calendarEvents.masterEventId, id));
    await createTaskFromEvent(userA, dates.find(({ recurrenceId }) => recurrenceId === THE_17TH)!.id);
    expect(await shown()).toEqual(["2027-03-03", "2027-03-10", "2027-03-17 in tasks", "2027-03-24", "2027-03-31"]);
  });

  it("is refused for a date that the series doesn't have, or no longer has", async () => {
    const id = await addOwn();
    for (const key of ["2027-03-11T19:00:00.000Z", "2027-04-07T18:00:00.000Z", "2027-03-10", "x", "", 7]) {
      expect(await createTaskFromEventAction(id, key)).toMatchObject({ ok: false });
    }
    await deleteEventAction(id, THE_10TH);
    await edit(id, { title: "Exam", startTime: "16:00", endTime: "17:00", startDay: "2027-03-17", endDay: "2027-03-17", repeat: undefined }, THE_17TH);
    expect(await createTaskFromEventAction(id, THE_10TH)).toMatchObject({ ok: false });
    expect(await createTaskFromEventAction(id, THE_17TH)).toMatchObject({ ok: false });
    expect(await createTaskFromEventAction((await changedOf()).id, THE_17TH)).toMatchObject({ ok: false });
    expect(await dues()).toEqual([]);
  });

  it("is made once when it is asked for twice at once, and counts for the limit", async () => {
    const id = await addOwn();
    const results = await Promise.all([1, 2, 3].map(() => createTaskFromEvent(userA, id, THE_10TH)));
    expect(results.sort()).toEqual(["created", "exists", "exists"]);
    const limit = MAX_PER_USER.tasks;
    MAX_PER_USER.tasks = 1;
    try {
      expect(await createTaskFromEventAction(id, THE_17TH)).toMatchObject({ ok: false, error: expect.stringContaining("limit") });
      expect(await createTaskFromEventAction(id, THE_10TH)).toMatchObject({ ok: true });
    } finally {
      MAX_PER_USER.tasks = limit;
    }
  });
});

describe("a newer file", () => {
  async function withTasks(...keys: string[]) {
    const calendarId = await upload(lab());
    for (const key of keys) expect(await createTaskFromEvent(userA, await seriesOf(), key)).toBe("created");
    return calendarId;
  }
  const at = (time: string) => LAB.replace("T140000", `T${time}`);

  it("moves the class to another hour, and its untouched tasks along", async () => {
    const calendarId = await withTasks(THE_3RD, THE_10TH, THE_17TH);
    await db.update(tasks).set({ dueAt: null, dueDate: "2027-03-09" }).where(eq(tasks.dueAt, new Date(THE_10TH)));
    await reupload(calendarId, lab(at("153000")));
    expect(await dues()).toEqual(["2027-03-03T20:30:00.000Z", "2027-03-17T19:30:00.000Z", "2027-03-09"]);
    // The edited one still belongs to its date.
    expect(await shown()).toEqual(["2027-03-10 in tasks", "2027-03-24", "2027-03-31"]);
  });

  it("moves the class to another weekday", async () => {
    const calendarId = await withTasks(THE_10TH);
    await reupload(calendarId, lab(LAB.replace("0303", "0304")));
    expect(await dues()).toEqual(["2027-03-11T19:00:00.000Z"]);
    expect(await shown()).toEqual(["2027-03-04", "2027-03-18", "2027-03-25", "2027-04-01"]);
  });

  it("doesn't give two tasks the same date", async () => {
    // Mondays and Wednesdays become Wednesdays and Fridays.
    const days = (start: string, rule: string) => vevent("UID:day", "SUMMARY:Day", `DTSTART;VALUE=DATE:${start}`, `RRULE:FREQ=WEEKLY;BYDAY=${rule}`);
    const calendarId = await upload(days("20270301", "MO,WE"));
    for (const key of ["2027-03-08", "2027-03-10"]) await createTaskFromEvent(userA, await seriesOf(), key);
    await reupload(calendarId, days("20270303", "WE,FR"));
    expect(await dues()).toEqual(["2027-03-08", "2027-03-10"]);
    expect(await links()).toEqual(["2027-03-08", "2027-03-10"]);
  });

  it("starts the class on its second date, which moves no task", async () => {
    const twice = (start: string) => vevent("UID:lab", "SUMMARY:Lab", LAB.replace("0303", start), "DURATION:PT1H", "RRULE:FREQ=WEEKLY;BYDAY=WE,FR");
    const calendarId = await upload(twice("0303"));
    for (const key of [THE_3RD, THE_10TH]) await createTaskFromEvent(userA, await seriesOf(), key);
    await reupload(calendarId, twice("0305"));
    expect(await dues()).toEqual([THE_3RD, THE_10TH]);
    await reupload(calendarId, twice("0303"));
    expect(await dues()).toEqual([THE_3RD, THE_10TH]);
    expect(await links()).toEqual([THE_3RD, THE_10TH]);
  });

  it("starts the class two weeks later, which moves no task", async () => {
    const calendarId = await withTasks(THE_10TH, THE_17TH);
    await reupload(calendarId, lab(LAB.replace("0303", "0317")));
    expect(await dues()).toEqual([THE_10TH, THE_17TH]);
  });

  it("moves, cancels or drops a single date", async () => {
    const calendarId = await withTasks(THE_10TH, THE_17TH);
    await reupload(calendarId, lab(), movedLab("20270310T190000Z", "DTSTART:20270312T150000Z"));
    expect(await dues()).toEqual(["2027-03-12T15:00:00.000Z", THE_17TH]);
    expect(await shown()).toEqual(without("2027-03-10", "2027-03-17"));

    await reupload(calendarId, lab(LAB, "EXDATE:20270310T190000Z"));
    // The class is off, and the student still has the task. It is free to delete.
    expect(await db.$count(tasks, eq(tasks.userId, userA))).toBe(2);
    expect(await shown()).toEqual(without("2027-03-10", "2027-03-17"));
  });

  it("leaves out the series but has its moved date, and brings it back", async () => {
    const moved = movedLab("20270310T190000Z", "DTSTART:20270312T150000Z");
    const calendarId = await upload(lab(), moved);
    await createTaskFromEvent(userA, (await changedOf()).id);
    await createTaskFromEvent(userA, await seriesOf(), THE_17TH);
    await reupload(calendarId, moved);
    expect(await shown()).toEqual([]);
    expect(await links()).toEqual([THE_10TH, null]);
    await reupload(calendarId, lab(), movedLab("20270310T190000Z", "DTSTART:20270312T160000Z"));
    expect(await dues()).toEqual(["2027-03-12T16:00:00.000Z", THE_17TH]);
    expect(await shown()).toEqual(without("2027-03-10"));
  });

  it("turns an event into a series and back", async () => {
    const single = (start: string) => vevent("UID:lab", "SUMMARY:Lab", start, "DURATION:PT1H");
    const calendarId = await upload(single(LAB));
    await createTaskFromEvent(userA, await seriesOf());
    await reupload(calendarId, lab(LAB.replace("0303", "0310")));
    expect(await dues()).toEqual([THE_10TH]);
    expect(await links()).toEqual([THE_10TH]);
    await reupload(calendarId, single(LAB.replace("0303", "0317")));
    expect(await dues()).toEqual([THE_17TH]);
    expect(await links()).toEqual([""]);
    expect(await shown()).toEqual([]);
  });

  it("waits for a task that is being made, and moves it too", async () => {
    const calendarId = await withTasks();
    const id = await seriesOf();
    await collide(
      async (tx) => {
        await lockForUser(tx, "calendar", userA);
        await tx.insert(tasks).values({ userId: userA, title: "Lab", position: "V", sourceEventId: id, sourceOccurrenceKey: THE_10TH, dueAt: new Date(THE_10TH) });
      },
      () => reupload(calendarId, lab(at("160000"))),
    );
    expect(await dues()).toEqual(["2027-03-10T21:00:00.000Z"]);
  });

  it("is saved first, and a task of its old date is refused", async () => {
    const calendarId = await withTasks();
    const id = await seriesOf();
    const outcome = await collide(
      async (tx) => {
        await lockForUser(tx, "calendar", userA);
        // The series itself stays as it is, so its own row doesn't make the other tab wait.
        await tx.insert(calendarEvents).values({
          userId: userA, calendarSourceId: calendarId, icsUid: "lab", masterEventId: id, recurrenceId: THE_10TH, title: "Lab",
          isAllDay: true, startDate: "2027-03-12", endDate: "2027-03-13",
        });
      },
      () => createTaskFromEvent(userA, id, THE_10TH),
    );
    expect(outcome).toBe("unavailable");
  });
});

describe("an own series", () => {
  it("takes the tasks of its dates along to another hour or weekday", async () => {
    const id = await addOwn();
    for (const key of [THE_10TH, THE_17TH]) await createTaskFromEvent(userA, id, key);
    expect(await edit(id, { startTime: "16:00", endTime: "17:00" })).toMatchObject({ ok: true });
    expect(await dues()).toEqual(["2027-03-10T21:00:00.000Z", "2027-03-17T20:00:00.000Z"]);
    const friday = { startDay: "2027-03-05", endDay: "2027-03-05", repeat: { kind: "weekly", days: ["FR"], until: "" } };
    expect(await edit(id, friday)).toMatchObject({ ok: true });
    expect(await dues()).toEqual(["2027-03-12T19:00:00.000Z", "2027-03-19T18:00:00.000Z"]);
    expect((await shown()).filter((text) => text.includes("tasks"))).toEqual(["2027-03-12 in tasks", "2027-03-19 in tasks"]);
  });

  it("keeps the tasks where they are when it only starts on a later date", async () => {
    const days = { repeat: { kind: "weekly", days: ["MO", "WE", "FR"], until: "" } };
    const id = await addOwn(days);
    for (const key of [THE_3RD, THE_10TH]) await createTaskFromEvent(userA, id, key);
    expect(await edit(id, { ...days, startDay: "2027-03-05", endDay: "2027-03-05" })).toMatchObject({ ok: true });
    expect(await dues()).toEqual([THE_3RD, THE_10TH]);
    // Its date is back, with its task.
    expect(await edit(id, days)).toMatchObject({ ok: true });
    expect((await shown()).filter((text) => text.includes("tasks"))).toEqual(["2027-03-03 in tasks", "2027-03-10 in tasks"]);
  });

  it("takes the task along when one date moves, also a second time", async () => {
    const id = await addOwn();
    await createTaskFromEvent(userA, id, THE_10TH);
    const day = (startDay: string) => ({ startDay, endDay: startDay, repeat: undefined });
    expect(await edit(id, day("2027-03-11"), THE_10TH)).toMatchObject({ ok: true });
    expect(await dues()).toEqual(["2027-03-11T19:00:00.000Z"]);
    const changed = await changedOf();
    expect(await edit(changed.id, { ...day("2027-03-12"), repeat: once })).toMatchObject({ ok: true });
    expect(await dues()).toEqual(["2027-03-12T19:00:00.000Z"]);
    expect(await shown()).toEqual(["2027-03-03", "2027-03-12 in tasks", ...WEDNESDAYS.slice(2)]);
    // It is asked for again from the changed date.
    expect(await createTaskFromEvent(userA, changed.id)).toBe("exists");
  });

  it("keeps the tasks when a date, the repeating or the whole series goes", async () => {
    const id = await addOwn();
    for (const key of [THE_3RD, THE_10TH, THE_17TH]) await createTaskFromEvent(userA, id, key);
    expect(await deleteEventAction(id, THE_10TH)).toMatchObject({ ok: true });
    expect(await shown()).toEqual(["2027-03-03 in tasks", "2027-03-17 in tasks", "2027-03-24", "2027-03-31"]);
    expect(await edit(id, { repeat: once })).toMatchObject({ ok: true });
    expect(await shown()).toEqual(["2027-03-03 in tasks"]);
    // An old tab still shows the other dates.
    expect(await createTaskFromEventAction(id, "2027-03-24T18:00:00.000Z")).toMatchObject({ ok: false });
    expect(await deleteEventAction(id)).toMatchObject({ ok: true });
    expect(await dues()).toEqual([THE_3RD, THE_10TH, THE_17TH]);
    expect(await links()).toEqual([null, null, null]);
  });

  it("gives the task of an event that now repeats to its first date", async () => {
    const id = await addOwn({ repeat: once });
    await createTaskFromEvent(userA, id);
    await edit(id, {});
    expect(await shown()).toEqual(["2027-03-03 in tasks", ...WEDNESDAYS.slice(1)]);
    expect(await createTaskFromEvent(userA, id, THE_3RD)).toBe("exists");
  });
});

it("keeps the tasks of all dates when the calendar is deleted", async () => {
  const calendarId = await upload(lab());
  for (const key of [THE_10TH, THE_17TH]) await createTaskFromEvent(userA, await seriesOf(), key);
  expect(await deleteCalendar(userA, calendarId)).toBe(true);
  expect(await dues()).toEqual([THE_10TH, THE_17TH]);
});

it("moves as many tasks as an account can hold at once", async () => {
  const daily = (time: string) => vevent("UID:lab", "SUMMARY:Lab", `DTSTART;TZID=America/New_York:20200101T${time}`, "RRULE:FREQ=DAILY");
  const calendarId = await upload(daily("140000"));
  const id = await seriesOf();
  await db.execute(sql`INSERT INTO tasks (user_id, title, position, source_event_id, source_occurrence_key, due_at)
    SELECT ${userA}, 'Lab', 'V' || n || 'V', ${id}, to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), at
    FROM generate_series(1, ${MAX_PER_USER.tasks}::int) n, LATERAL (SELECT (timestamp '2020-01-01 14:00' + n * interval '1 day') AT TIME ZONE 'America/New_York' AS at) days`);
  const startedAt = performance.now();
  expect(await reupload(calendarId, daily("150000"))).toBe(true);
  // It takes about a second. One query for each task would take many.
  expect(performance.now() - startedAt).toBeLessThan(10_000);
  const moved = sql`to_char(${tasks.dueAt} AT TIME ZONE 'America/New_York', 'HH24:MI') = '15:00'`;
  expect(await db.$count(tasks, and(eq(tasks.userId, userA), eq(tasks.sourceEventId, id), moved))).toBe(MAX_PER_USER.tasks);
  expect(await shown()).toEqual([]);
}, 30_000);

it("gives a task from before the migration to the first date of its series", async () => {
  await upload(lab(), vevent("UID:day", "SUMMARY:Day", "DTSTART;VALUE=DATE:20270302", "RRULE:FREQ=WEEKLY"), vevent("UID:once", "SUMMARY:Once", "DTSTART:20270305T100000Z"));
  const events = await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userA));
  await db.insert(tasks).values(events.map(({ id, title }) => ({ userId: userA, title, sourceEventId: id, position: "V" })));
  const name = readdirSync("drizzle").find((file) => file.endsWith("_tasks_from_repeating_events.sql"))!;
  const update = readFileSync(`drizzle/${name}`, "utf8").split("--> statement-breakpoint").find((part) => part.includes("UPDATE"))!;
  await db.execute(sql.raw(update));
  expect(await links()).toEqual(["", "2027-03-02", THE_3RD]);
  expect((await shown()).slice(0, 3)).toEqual(["2027-03-02 in tasks", "2027-03-09", "2027-03-16"]);
});

it("keeps User B away from User A's dates and tasks", async () => {
  const id = await addOwn();
  await createTaskFromEvent(userA, id, THE_10TH);
  const before = await shown();
  session.userId = userB;
  expect(await createTaskFromEventAction(id, THE_17TH)).toMatchObject({ ok: false });
  expect(await createTaskFromEventAction(id, THE_10TH)).toMatchObject({ ok: false });
  expect(await db.$count(tasks, eq(tasks.userId, userB))).toBe(0);
  expect(await shown()).toEqual(before);
  expect(await listMonthEvents(userB, MARCH, NEW_YORK)).toEqual([]);
});
