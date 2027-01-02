import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

import {
  createTaskFromEventAction,
  importUploadAction,
  previewUploadAction,
} from "@/app/(app)/calendar/actions";
import { createCardAction, createDeckAction } from "@/app/(app)/flashcards/actions";
import { createQuizAction } from "@/app/(app)/flashcards/quizzes/actions";
import { endSession, startSession } from "@/app/(app)/focus/actions";
import { createJournalEntryAction } from "@/app/(app)/journal/actions";
import { createNoteAction } from "@/app/(app)/notes/actions";
import { createFolderAction } from "@/app/(app)/notes/organize-actions";
import { createReminderAction } from "@/app/(app)/reminders/actions";
import { createTagAction, createTaskAction } from "@/app/(app)/tasks/actions";
import { deleteEvent } from "@/db/queries/calendar";
import { createDeck } from "@/db/queries/flashcards";
import { saveJournalEntry } from "@/db/queries/journal";
import { saveNote } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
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
/** Opens a new one, and saves text in it. Returns the refusal, if any. */
async function newNote() {
  const refusal = await createNoteAction();
  if (refusal !== undefined) return refusal;
  return saveNote(session.userId, randomUUID(), 0, { title: "Essay", bodyMd: "" });
}
async function newEntry() {
  const refusal = await createJournalEntryAction();
  if (refusal !== undefined) return refusal;
  return saveJournalEntry(session.userId, randomUUID(), 0, ENTRY, "2026-12-25");
}
const ENTRY = { bodyMd: "Text", entryType: "freeform", moodLevel: null } as const;
let tagNumber = 0;
const newFolder = () => createFolderAction(`Folder ${++tagNumber}`);
const newTag = () => createTagAction({ name: `Tag ${++tagNumber}`, colorToken: "info" });
const newDeck = () => createDeckAction(randomUUID(), `Deck ${++tagNumber}`);
const newQuiz = () => createQuizAction(randomUUID(), { title: "Midterm", deckId: null, count: 1 });
const decks = new Map<string, string>();
async function newCard() {
  const deckId = decks.get(session.userId) ?? randomUUID();
  decks.set(session.userId, deckId);
  await createDeck(session.userId, deckId, "Biology");
  return createCardAction(deckId, randomUUID(), { frontMd: "Front", backMd: "Back" });
}

async function newSession() {
  const result = await startSession({ taskId: null, isFlowtime: true });
  if ("refusal" in result) return result.refusal;
  await endSession(result.session.id, { stoppingPoint: "", nextAction: "", scratchpad: "" });
}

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
  ["notes", newNote],
  ["note folders", newFolder],
  ["journal entries", newEntry],
  ["reminders", newReminder],
  ["focus sessions", newSession],
  ["decks", newDeck],
  ["flashcards", newCard],
  ["quizzes", newQuiz],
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

// Both were opened while there was room for one.
it("refuses the first save of a note or an entry on a full account, but not a repeated one", async () => {
  const [id, other] = [randomUUID(), randomUUID()];
  const note = { title: "Essay", bodyMd: "" };
  await saveNote(userA, id, 0, note);
  expect(await saveNote(userA, other, 0, note)).toEqual({ status: "full" });
  expect(await saveNote(userA, id, 0, note)).toEqual({ status: "saved", version: 2 });

  await saveJournalEntry(userA, id, 0, ENTRY, "2026-12-25");
  expect(await saveJournalEntry(userA, other, 0, ENTRY, "2026-12-25")).toEqual({ status: "full" });
  expect(await saveJournalEntry(userA, id, 0, ENTRY, "2026-12-25")).toEqual({ status: "saved", version: 2 });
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

it("still opens the focus session that is there already", async () => {
  const first = await startSession({ taskId: null, isFlowtime: true });
  expect(await isFull(userA, "focus sessions")).toBe(true);
  expect(await startSession({ taskId: null, isFlowtime: true })).toEqual({ ...first, started: false });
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

it("still accepts another try of an import that was the last that fits", async () => {
  const form = upload();
  form.set("newId", randomUUID());
  expect(await importUploadAction(form)).toMatchObject({ ok: true });
  expect(await isFull(userA, "calendars")).toBe(true);
  expect(await importUploadAction(form)).toEqual({ ok: true, data: "saved before" });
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
