import { eq, inArray } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";

import {
  createTaskFromEventAction,
  importUploadAction,
  previewUploadAction,
} from "@/app/(app)/calendar/actions";
import { createFocusNote } from "@/app/(app)/focus/actions";
import { createJournalEntryAction } from "@/app/(app)/journal/actions";
import { createNoteAction } from "@/app/(app)/notes/actions";
import { createReminderAction } from "@/app/(app)/reminders/actions";
import { createTagAction, createTaskAction } from "@/app/(app)/tasks/actions";
import { db } from "@/db";
import { deleteEvent } from "@/db/queries/calendar";
import { isFull } from "@/db/queries/storage";
import { journalEntries, notes } from "@/db/schema";
import type { Limited } from "@/lib/storage-limits";

import { insertCalendar } from "./calendar/helpers";
import { vcalendar, vevent } from "./ics/helpers";
import { testUserFactory } from "./users";

// Real limits would need thousands of rows.
vi.mock("@/lib/storage-limits", async (importActual) => {
  const actual = await importActual<typeof import("@/lib/storage-limits")>();
  for (const kind of Object.keys(actual.MAX_PER_USER)) actual.MAX_PER_USER[kind as Limited] = 1;
  return actual;
});
// The session has its own tests. Here it only decides who is calling.
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/lib/auth/session", () => ({
  getUserId: async () => session.userId,
  requireUserId: async () => session.userId,
  requireProfile: async () => ({ userId: session.userId, timezone: "UTC" }),
}));
// These only work inside a request to Next.js.
vi.mock("next/cache", () => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => "opened" }));

const createUser = testUserFactory();
let userA: string;
let userB: string;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  session.userId = userA;
});

const essay = vevent("UID:essay", "SUMMARY:Essay", "DTSTART:20250314");
const newTask = () =>
  createTaskAction({
    title: "Essay",
    descriptionMd: "",
    priority: "none",
    dueDate: null,
    dueAt: null,
    tagIds: [],
    checklist: [],
  });
const newReminder = () =>
  createReminderAction({
    title: "Pay rent",
    day: "2199-01-01",
    time: "09:00",
    repeat: { kind: "none", days: [], until: "" },
    timeZone: "UTC",
    byEmail: false,
  });
let tagNumber = 0;
const newTag = () => createTagAction({ name: `Tag ${++tagNumber}`, colorToken: "info" });

function upload(calendarId = "") {
  const form = new FormData();
  form.set("file", new File([vcalendar(essay)], "Fall.ics"));
  form.set("calendarId", calendarId);
  form.set("name", "Fall");
  form.set("update", JSON.stringify(["essay"]));
  form.set("restore", "[]");
  return form;
}

it.each<[Limited, () => Promise<unknown>]>([
  ["tasks", newTask],
  ["tags", newTag],
  ["notes", createNoteAction],
  ["journal entries", createJournalEntryAction],
  ["reminders", newReminder],
  ["calendars", () => importUploadAction(upload())],
])("refuses more %s than the limit, counting only the user's own", async (kind, create) => {
  const refusal = expect.stringContaining(`You have reached the limit of 1 ${kind}.`);
  const messageOf = (result: unknown) =>
    result && typeof result === "object" && "error" in result ? result.error : result;

  expect(messageOf(await create())).not.toEqual(refusal);
  expect(await isFull(userA, kind)).toBe(true);
  expect(messageOf(await create())).toEqual(refusal);

  session.userId = userB;
  expect(await isFull(userB, kind)).toBe(false);
  expect(messageOf(await create())).not.toEqual(refusal);
  expect(await isFull(userB, kind)).toBe(true);
});

it.each([
  ["note", notes, createNoteAction, "notes"],
  ["note beside the timer", notes, createFocusNote, "notes"],
  ["journal entry", journalEntries, createJournalEntryAction, "journal entries"],
] as const)("a blank %s from over a week ago makes room for a new one", async (_, table, create, kind) => {
  const rowsOf = async (userId: string) =>
    (await db.select({ id: table.id }).from(table).where(eq(table.userId, userId))).map(({ id }) => id);
  const change = (values: { createdAt: Date; bodyMd?: string }) => db.update(table).set(values);
  const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  session.userId = userB;
  await create();
  session.userId = userA;
  await create();
  const [mine, theirs] = [await rowsOf(userA), await rowsOf(userB)];

  // A tab can still be open with it.
  await change({ createdAt: daysAgo(6) }).where(eq(table.userId, userA));
  await create();
  expect(await rowsOf(userA)).toEqual(mine);

  await change({ createdAt: daysAgo(8), bodyMd: "Text" }).where(eq(table.userId, userA));
  await create();
  expect(await rowsOf(userA)).toEqual(mine);

  await change({ createdAt: daysAgo(8), bodyMd: "" }).where(inArray(table.userId, [userA, userB]));
  await create();
  const [id, ...rest] = await rowsOf(userA);
  expect(rest).toEqual([]);
  expect(mine).not.toContain(id);
  expect(await rowsOf(userB)).toEqual(theirs);
  expect(await isFull(userA, kind)).toBe(true);
});

it("counts changed dates of an imported series only once the student deletes them", async () => {
  const lecture = ["UID:lecture", "SUMMARY:Lecture"];
  const { idOf } = await insertCalendar(userA, [
    essay,
    vevent(...lecture, "DTSTART:20250310T140000Z", "RRULE:FREQ=DAILY"),
    vevent(...lecture, "DTSTART:20250311T160000Z", "RECURRENCE-ID:20250311T140000Z"),
  ]);
  // Only hides it. The student had no part in how many events the file has.
  await deleteEvent(userA, idOf("essay"));
  expect(await isFull(userA, "events")).toBe(false);
  await deleteEvent(userA, idOf("lecture", "2025-03-11T14:00:00.000Z"));
  expect(await isFull(userA, "events")).toBe(true);
});

it("counts a task made from an event", async () => {
  const { idOf } = await insertCalendar(userA, [essay]);
  await newTask();
  expect(await createTaskFromEventAction(idOf("essay"))).toMatchObject({
    ok: false,
    error: expect.stringContaining("1 tasks"),
  });
});

it("still accepts a second click on an event whose task was the last that fits", async () => {
  const { idOf } = await insertCalendar(userA, [essay]);
  expect(await createTaskFromEventAction(idOf("essay"))).toMatchObject({ ok: true });
  expect(await isFull(userA, "tasks")).toBe(true);
  expect(await createTaskFromEventAction(idOf("essay"))).toMatchObject({ ok: true });
});

it("stops a new calendar at the preview but still updates the one that is there", async () => {
  const { calendarId } = await insertCalendar(userA, [essay]);

  expect(await previewUploadAction(upload())).toMatchObject({
    ok: false,
    error: expect.stringContaining("1 calendars"),
  });
  expect(await previewUploadAction(upload(calendarId))).toMatchObject({ ok: true });
  expect(await importUploadAction(upload(calendarId))).toMatchObject({ ok: true });
});
