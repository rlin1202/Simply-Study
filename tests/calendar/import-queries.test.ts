import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { createTaskFromEvent, deleteEvent } from "@/db/queries/calendar";
import {
  deleteCalendar,
  getImportedEvents,
  importNewCalendar,
  listUploadedCalendars,
  setCalendarVisible,
  updateCalendar,
} from "@/db/queries/calendar-import";
import { calendarEvents, calendarSources, tasks } from "@/db/schema";
import { groupChanges } from "@/lib/ics/changes";
import { compareIcsEvents } from "@/lib/ics/compare";

import { parseOk, vcalendar, vevent } from "../ics/helpers";
import { testUserFactory } from "../users";

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
});

const NOW = new Date("2025-03-01T00:00:00Z");
const event = (uid: string, date: string, ...lines: string[]) =>
  vevent(`UID:${uid}`, `SUMMARY:${uid}`, `DTSTART:${date}`, ...lines);
const lecture = event("lecture", "20250303T140000Z", "RRULE:FREQ=WEEKLY");
const moved = (occurrence: string) =>
  event("lecture", "20250312T140000Z", `RECURRENCE-ID:${occurrence}`);

const upload = (userId: string, ...events: string[]) =>
  importNewCalendar(userId, { name: "Canvas", colorToken: "info" }, parseOk(vcalendar(...events)).events);

/** Uploads a newer file and ticks everything, unless told otherwise. */
async function reupload(
  userId: string,
  calendarId: string,
  events: string[],
  ticked: { update?: string[]; restore?: string[] } = {},
) {
  const file = parseOk(vcalendar(...events));
  const all = events.map((text) => /UID:(.*)/.exec(text)![1].trim());
  const existing = (await rowsOf(calendarId)).map(({ icsUid }) => icsUid!);
  return updateCalendar(
    userId,
    calendarId,
    file,
    { update: new Set(ticked.update ?? [...all, ...existing]), restore: new Set(ticked.restore) },
    NOW,
  );
}

const rowsOf = (calendarId: string) =>
  db.select().from(calendarEvents).where(eq(calendarEvents.calendarSourceId, calendarId));
/** Event titles with their start, without the deleted ones. */
const shown = async (calendarId: string) =>
  (await rowsOf(calendarId))
    .filter((row) => !row.deletedAt)
    .map((row) => `${row.title} ${row.startDate ?? row.startsAt?.toISOString().slice(0, 10)}`)
    .sort();
const idOf = async (calendarId: string, uid: string) =>
  (await rowsOf(calendarId)).find((row) => row.icsUid === uid && row.recurrenceId === "")!.id;
const taskOf = async (userId: string) =>
  (await db.select().from(tasks).where(eq(tasks.userId, userId)))[0];

describe("a new calendar", () => {
  it("saves every field and links a changed occurrence to its series", async () => {
    const file = parseOk(vcalendar(moved("20250310T140000Z"), lecture, event("exam", "20250320")));
    const calendarId = await importNewCalendar(userA, { name: "Canvas", colorToken: "info" }, file.events);

    // Nothing is different from the file, so everything survived the round trip.
    const existing = (await getImportedEvents(userA, calendarId))!;
    expect(groupChanges(compareIcsEvents(existing, file, NOW))).toEqual([]);

    const rows = await rowsOf(calendarId);
    const series = rows.find((row) => row.rrule)!;
    expect(rows.find((row) => row.recurrenceId)!.masterEventId).toBe(series.id);
    expect(await listUploadedCalendars(userA)).toEqual([
      { id: calendarId, name: "Canvas", colorToken: "info", isVisible: true },
    ]);
  });

  it("keeps two uploads of one file apart", async () => {
    const [first, second] = [await upload(userA, lecture), await upload(userA, lecture)];
    expect([(await rowsOf(first)).length, (await rowsOf(second)).length]).toEqual([1, 1]);
  });

  it("saves more events than fit in one statement", async () => {
    const many = Array.from({ length: 2_500 }, (_, i) => event(`e${i}`, "20250320"));
    expect(await rowsOf(await upload(userA, ...many))).toHaveLength(2_500);
  });
});

describe("updating a calendar", () => {
  it("adds, changes and removes the ticked events only", async () => {
    const calendarId = await upload(
      userA,
      event("move", "20250310"),
      event("stay", "20250310"),
      event("gone", "20250310"),
      event("spared", "20250310"),
    );
    const newer = [
      event("move", "20250311"),
      event("stay", "20250311"),
      event("new", "20250312"),
      event("skipped", "20250312"),
    ];
    await reupload(userA, calendarId, newer, { update: ["move", "gone", "new"] });
    expect(await shown(calendarId)).toEqual([
      "move 2025-03-11",
      "new 2025-03-12",
      "spared 2025-03-10",
      "stay 2025-03-10",
    ]);
  });

  it("keeps the id of a changed event, so its task stays linked", async () => {
    const calendarId = await upload(userA, event("essay", "20250310"));
    const id = await idOf(calendarId, "essay");
    await reupload(userA, calendarId, [event("essay", "20250311")]);
    expect(await idOf(calendarId, "essay")).toBe(id);
  });

  it("makes a deletion wait for an upload that is being saved", async () => {
    const calendarId = await upload(userA, event("essay", "20250310"));
    const id = await idOf(calendarId, "essay");
    let deletion!: Promise<boolean>;
    await db.transaction(async (tx) => {
      // Stands in for `updateCalendar`, which holds this lock while it compares and saves.
      await lockForUser(tx, "calendar", userA);
      let isDone = false;
      deletion = deleteEvent(userA, id).finally(() => (isDone = true));
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(isDone).toBe(false);
    });
    expect(await deletion).toBe(true);
  });

  it("does not bring back an event that is deleted while the upload waits", async () => {
    const calendarId = await upload(userA, event("essay", "20250310"));
    const id = await idOf(calendarId, "essay");
    let update!: Promise<boolean>;
    await db.transaction(async (tx) => {
      // Stands in for `deleteEvent`, which holds this lock until the event is gone.
      await lockForUser(tx, "calendar", userA);
      await tx.update(calendarEvents).set({ deletedAt: NOW }).where(eq(calendarEvents.id, id));
      update = reupload(userA, calendarId, [event("essay", "20250312")]);
      // Long enough for the upload to compare the event as it was before, if it didn't wait.
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(await update).toBe(true);
    expect(await shown(calendarId)).toEqual([]);
  });

  it("keeps an occurrence that is still in the file when its series is not", async () => {
    const occurrence = moved("20250310T140000Z");
    const calendarId = await upload(userA, lecture, occurrence);
    await reupload(userA, calendarId, [occurrence]);
    expect(await shown(calendarId)).toEqual(["lecture 2025-03-12"]);
  });

  it("links an occurrence that was saved before its series", async () => {
    const occurrence = moved("20250310T140000Z");
    const calendarId = await upload(userA, occurrence);
    await reupload(userA, calendarId, [lecture, occurrence]);
    const rows = await rowsOf(calendarId);
    expect(rows.find((row) => row.recurrenceId)!.masterEventId).toBe(
      await idOf(calendarId, "lecture"),
    );
  });

  it("links a new occurrence to a series from an earlier upload", async () => {
    const calendarId = await upload(userA, lecture);
    await reupload(userA, calendarId, [lecture, moved("20250310T140000Z")]);
    const occurrence = (await rowsOf(calendarId)).find((row) => row.recurrenceId)!;
    expect(occurrence.masterEventId).toBe(await idOf(calendarId, "lecture"));
  });

  it("brings back a deleted event only if it is ticked", async () => {
    const calendarId = await upload(userA, event("essay", "20250310"));
    await deleteEvent(userA, await idOf(calendarId, "essay"));

    const newer = [event("essay", "20250311")];
    await reupload(userA, calendarId, newer);
    expect(await shown(calendarId)).toEqual([]);
    await reupload(userA, calendarId, newer, { update: [], restore: ["essay"] });
    expect(await shown(calendarId)).toEqual(["essay 2025-03-11"]);
  });

  it("gives the same result when two tabs upload at once", async () => {
    const calendarId = await upload(userA, event("a", "20250310"));
    const newer = [event("a", "20250311"), event("b", "20250312")];
    await Promise.all([1, 2, 3].map(() => reupload(userA, calendarId, newer)));
    expect(await shown(calendarId)).toEqual(["a 2025-03-11", "b 2025-03-12"]);
  });
});

describe("linked tasks", () => {
  async function linkedTask() {
    const calendarId = await upload(userA, event("essay", "20250310"));
    await createTaskFromEvent(userA, await idOf(calendarId, "essay"));
    return calendarId;
  }

  it("moves an untouched task with its event", async () => {
    const calendarId = await linkedTask();
    await reupload(userA, calendarId, [event("essay", "20250311T150000Z")]);
    expect(await taskOf(userA)).toMatchObject({
      dueDate: null,
      dueAt: new Date("2025-03-11T15:00:00Z"),
    });
  });

  it("leaves a task alone if the user gave it another date", async () => {
    const calendarId = await linkedTask();
    await db.update(tasks).set({ dueDate: "2025-03-08" }).where(eq(tasks.userId, userA));
    await reupload(userA, calendarId, [event("essay", "20250311")]);
    expect((await taskOf(userA)).dueDate).toBe("2025-03-08");
  });

  it("keeps the task when its event or calendar goes away", async () => {
    const calendarId = await linkedTask();
    await reupload(userA, calendarId, [event("other", "20250310")]);
    expect(await taskOf(userA)).toMatchObject({ sourceEventId: null, dueDate: "2025-03-10" });

    await createTaskFromEvent(userA, await idOf(calendarId, "other"));
    expect(await deleteCalendar(userA, calendarId)).toBe(true);
    expect(await db.select().from(tasks).where(eq(tasks.userId, userA))).toHaveLength(2);
    expect(await rowsOf(calendarId)).toEqual([]);
  });
});

describe("tenant isolation", () => {
  it("gives User B no way to read or change User A's calendar", async () => {
    const calendarId = await upload(userA, event("essay", "20250310"));
    const before = await rowsOf(calendarId);

    expect(await listUploadedCalendars(userB)).toEqual([]);
    expect(await getImportedEvents(userB, calendarId)).toBeNull();
    expect(await reupload(userB, calendarId, [event("essay", "20250311")])).toBe(false);
    expect(await setCalendarVisible(userB, calendarId, false)).toBe(false);
    expect(await deleteCalendar(userB, calendarId)).toBe(false);

    expect(await rowsOf(calendarId)).toEqual(before);
    expect((await listUploadedCalendars(userA))[0].isVisible).toBe(true);
  });

  it("does not treat a native calendar as an upload", async () => {
    const [{ id }] = await db
      .insert(calendarSources)
      .values({ userId: userA, name: "Mine", kind: "native", colorToken: "info" })
      .returning();
    expect(await listUploadedCalendars(userA)).toEqual([]);
    expect(await deleteCalendar(userA, id)).toBe(false);
  });
});
