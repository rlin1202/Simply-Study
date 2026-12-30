import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createEventAction,
  deleteEventAction,
  loadEventAction,
  updateEventAction,
} from "@/app/(app)/calendar/actions";
import { db } from "@/db";
import { listMonthEvents } from "@/db/queries/calendar";
import { getImportedEvents, updateCalendar } from "@/db/queries/calendar-import";
import { getOwnEvent } from "@/db/queries/own-events";
import { calendarEvents, calendarSources, tasks } from "@/db/schema";
import { monthGrid, placeEvents } from "@/lib/calendar/month";
import { MAX_PER_USER } from "@/lib/storage-limits";

import { parseOk, vcalendar, vevent } from "../ics/helpers";
import { testUserFactory } from "../users";
import { insertCalendar } from "./helpers";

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
/** Every Wednesday from 14:00 to 15:00, from March 3. Clocks go forward on March 14. */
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
const THE_10TH = "2027-03-10T19:00:00.000Z";
const THE_17TH = "2027-03-17T18:00:00.000Z";
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

/** What User A's March shows, such as "2027-03-10 Lab". */
async function march() {
  const events = await listMonthEvents(userA, MARCH, NEW_YORK);
  const titles = new Map(events.map(({ id, title }) => [id, title]));
  return placeEvents(events, MARCH, NEW_YORK).map(({ eventId, firstDay }) => `${firstDay} ${titles.get(eventId)}`);
}

async function addSeries() {
  expect(await createEventAction(values)).toMatchObject({ ok: true });
  const [{ id }] = await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userA));
  return { id, version: (await getOwnEvent(userA, id))!.version };
}
const WHOLE = ["03", "10", "17", "24", "31"].map((day) => `2027-03-${day} Lab`);
const without = (day: string) => WHOLE.filter((text) => !text.startsWith(day));

it("shows a new series on each of its dates", async () => {
  await addSeries();
  expect(await march()).toEqual(WHOLE);
});

describe("one date of a series", () => {
  const moved = { ...values, title: "Exam", startDay: "2027-03-11", endDay: "2027-03-11", repeat: undefined };

  it("can be changed without touching the others", async () => {
    const { id } = await addSeries();
    const loaded = await loadEventAction(id, THE_10TH);
    expect(loaded).toMatchObject({ ok: true, data: { repeat: null, timing: { startsAt: new Date(THE_10TH) } } });
    const version = loaded.ok ? loaded.data.version : "";
    expect(await updateEventAction(id, moved, version, THE_10TH)).toMatchObject({ ok: true });
    expect((await march()).sort()).toEqual([...without("2027-03-10"), "2027-03-11 Exam"].sort());
    expect(await getOwnEvent(userA, id)).toMatchObject({ changedDates: 1 });
  });

  it("is refused if another tab changed it or the series first", async () => {
    const { id, version } = await addSeries();
    // Both forms loaded the same series, and only one of the two can win.
    const both = await Promise.all([
      updateEventAction(id, moved, version, THE_10TH),
      updateEventAction(id, moved, version, THE_10TH),
    ]);
    expect(both.map(({ ok }) => ok).sort()).toEqual([false, true]);

    const { version: next } = (await getOwnEvent(userA, id))!;
    expect(await updateEventAction(id, { ...values, title: "Seminar" }, next)).toMatchObject({ ok: true });
    expect(await updateEventAction(id, moved, version, THE_17TH)).toMatchObject({ ok: false });
  });

  it("can be deleted, and stays deleted when it was changed before", async () => {
    const { id, version } = await addSeries();
    expect(await deleteEventAction(id, THE_17TH)).toMatchObject({ ok: true });
    expect(await march()).toEqual(without("2027-03-17"));
    expect(await deleteEventAction(id, THE_17TH)).toMatchObject({ ok: false });

    await updateEventAction(id, moved, version, THE_10TH);
    const [changed] = await db
      .select()
      .from(calendarEvents)
      .where(and(eq(calendarEvents.userId, userA), eq(calendarEvents.title, "Exam")));
    expect(await deleteEventAction(changed.id)).toMatchObject({ ok: true });
    expect(await march()).toEqual(["2027-03-03 Lab", "2027-03-24 Lab", "2027-03-31 Lab"]);
  });

  it("must be a date that the series has", async () => {
    const { id, version } = await addSeries();
    for (const key of ["2027-03-10T19:00:01.000Z", "2027-04-07T18:00:00.000Z", "2027-03-10", "x", ""]) {
      expect(await loadEventAction(id, key)).toMatchObject({ ok: false });
      expect(await updateEventAction(id, moved, version, key)).toMatchObject({ ok: false });
      expect(await deleteEventAction(id, key)).toMatchObject({ ok: false });
    }
    expect(await march()).toEqual(WHOLE);
  });

  it("counts toward the limit, because each is a row", async () => {
    const { id, version } = await addSeries();
    const limit = MAX_PER_USER.events;
    MAX_PER_USER.events = 1;
    try {
      expect(await deleteEventAction(id, THE_17TH)).toMatchObject({ ok: false, error: expect.stringContaining("limit") });
      expect(await updateEventAction(id, moved, version, THE_10TH)).toMatchObject({ ok: false });
    } finally {
      MAX_PER_USER.events = limit;
    }
  });
});

describe("the whole series", () => {
  it("keeps changed dates it still has, and drops the others", async () => {
    const { id } = await addSeries();
    await deleteEventAction(id, THE_10TH);
    const { version } = (await getOwnEvent(userA, id))!;
    const longer = { ...values, repeat: { ...values.repeat, until: "2027-04-30" } };
    expect(await updateEventAction(id, longer, version)).toMatchObject({ ok: true });
    expect(await march()).toEqual([...without("2027-03-10"), "2027-04-07 Lab"].filter((text) => text <= "2027-04-10"));

    const { version: next } = (await getOwnEvent(userA, id))!;
    const later = { ...values, startTime: "16:00", endTime: "17:00" };
    expect(await updateEventAction(id, later, next)).toMatchObject({ ok: true });
    expect(await march()).toEqual(WHOLE);
    expect(await getOwnEvent(userA, id)).toMatchObject({ changedDates: 0 });
  });

  it("can stop repeating", async () => {
    const { id } = await addSeries();
    await deleteEventAction(id, THE_10TH);
    const { version } = (await getOwnEvent(userA, id))!;
    await updateEventAction(id, { ...values, repeat: { kind: "none", days: [], until: "" } }, version);
    expect(await march()).toEqual(["2027-03-03 Lab"]);
    expect(await db.$count(calendarEvents, eq(calendarEvents.userId, userA))).toBe(1);
  });

  it("takes its changed dates along when it is deleted", async () => {
    const { id } = await addSeries();
    await deleteEventAction(id, THE_10TH);
    expect(await deleteEventAction(id)).toMatchObject({ ok: true });
    expect(await db.$count(calendarEvents, eq(calendarEvents.userId, userA))).toBe(0);
  });

  it("says which field is wrong", async () => {
    const early = { ...values, repeat: { ...values.repeat, until: "2027-03-02" } };
    expect(await createEventAction(early)).toMatchObject({ ok: false, field: "until" });
    const unknown = { ...values, repeat: { ...values.repeat, kind: "hourly" } };
    expect(await createEventAction(unknown)).toMatchObject({ ok: false });
  });
});

describe("a date of an imported series", () => {
  const file = [vevent("UID:lecture", "SUMMARY:Lab", "DTSTART:20270303T190000Z", "DTEND:20270303T200000Z", "RRULE:FREQ=WEEKLY;COUNT=3")];

  it("can be deleted, and a new upload doesn't bring it back", async () => {
    const { calendarId, idOf } = await insertCalendar(userA, file);
    expect(await deleteEventAction(idOf("lecture"), THE_10TH)).toMatchObject({ ok: true });
    expect(await march()).toEqual(["2027-03-03 Lab", "2027-03-17 Lab"]);

    const newer = parseOk(vcalendar(...file.map((event) => event.replace("SUMMARY:Lab", "SUMMARY:Lab B"))));
    const selection = { update: new Set(["lecture"]), restore: new Set<string>() };
    expect(await updateCalendar(userA, calendarId, newer, selection)).toBe(true);
    expect(await march()).toEqual(["2027-03-03 Lab B", "2027-03-17 Lab B"]);
    expect(await getImportedEvents(userA, calendarId)).toHaveLength(2);
  });

  it("stays deleted when a newer file moves the class to another hour", async () => {
    const { calendarId, idOf } = await insertCalendar(userA, file);
    await deleteEventAction(idOf("lecture"), THE_10TH);
    const later = file.map((event) => event.replace("T190000Z", "T200000Z").replace("DTEND:20270303T200000Z", "DTEND:20270303T210000Z"));
    const selection = { update: new Set(["lecture"]), restore: new Set<string>() };
    expect(await updateCalendar(userA, calendarId, parseOk(vcalendar(...later)), selection)).toBe(true);
    expect(await march()).toEqual(["2027-03-03 Lab", "2027-03-17 Lab"]);
  });

  it("can't be edited", async () => {
    const { idOf } = await insertCalendar(userA, file);
    expect(await loadEventAction(idOf("lecture"), THE_10TH)).toMatchObject({ ok: false });
    expect(await updateEventAction(idOf("lecture"), values, "", THE_10TH)).toMatchObject({ ok: false });
  });
});

it("refuses new times for the whole series when another tab changed a date meanwhile", async () => {
  const { id, version } = await addSeries();
  await deleteEventAction(id, THE_10TH);
  const renamed = { ...values, title: "Lab B" };
  expect(await updateEventAction(id, renamed, version)).toMatchObject({ ok: false });
  expect(await march()).toEqual(without("2027-03-10"));
  const fresh = (await getOwnEvent(userA, id))!.version;
  expect(await updateEventAction(id, renamed, fresh)).toMatchObject({ ok: true });
});

it("doesn't show the task of its first date on every date", async () => {
  const { id } = await addSeries();
  await db.insert(tasks).values({ userId: userA, title: "Lab", sourceEventId: id, position: "V" });
  const [event] = await listMonthEvents(userA, MARCH, NEW_YORK);
  expect(event).toMatchObject({ id, linkedTask: null });
});

it("keeps User B away from User A's dates", async () => {
  const { id, version } = await addSeries();
  session.userId = userB;
  expect(await loadEventAction(id, THE_10TH)).toMatchObject({ ok: false });
  expect(await updateEventAction(id, values, version, THE_10TH)).toMatchObject({ ok: false });
  expect(await updateEventAction(id, values, version)).toMatchObject({ ok: false });
  expect(await deleteEventAction(id, THE_10TH)).toMatchObject({ ok: false });
  expect(await deleteEventAction(id)).toMatchObject({ ok: false });
  session.userId = userA;
  expect(await march()).toEqual(WHOLE);
  expect(await db.$count(calendarSources, eq(calendarSources.userId, userB))).toBe(0);
});
