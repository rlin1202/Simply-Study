import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/db";
import { lockForUser } from "@/db/locks";
import { createTaskFromEvent, deleteEvent, deleteOccurrence } from "@/db/queries/calendar";
import { importNewCalendar, updateCalendar } from "@/db/queries/calendar-import";
import { createCard } from "@/db/queries/flashcards";
import { endFocusSession, startFocusSession } from "@/db/queries/focus";
import { createJournalEntry, getJournalEntry, saveJournalEntry } from "@/db/queries/journal";
import { createOwnEvent, getOwnEvent, updateOwnEvent, updateOwnOccurrence } from "@/db/queries/own-events";
import { createReminder, finishReminder, listReminders, unfinishReminder, updateReminder } from "@/db/queries/own-reminders";
import { changePlannedWork, listPlannedFor, planWork } from "@/db/queries/planned-work";
import { startAttempt } from "@/db/queries/quiz-attempts";
import { createQuestion, createQuiz } from "@/db/queries/quizzes";
import { createTask, moveTask } from "@/db/queries/tasks";
import { calendarEvents, focusSessions, reminders, taskDoBlocks, tasks } from "@/db/schema";
import { NO_REPEAT } from "@/lib/calendar/repeat";
import type { EventTiming } from "@/lib/ics/types";

import { parseOk, vcalendar, vevent } from "../ics/helpers";
import { testUserFactory } from "../users";
import { collide } from "./race";

const createUser = testUserFactory();
let userId: string;

beforeEach(async () => {
  userId = await createUser();
});

const START = new Date("2027-01-04T10:00:00Z");
const NOW = new Date("2027-01-04T12:00:00Z");
const texts = { title: "Quiz", description: null, url: null };
const when = { isAllDay: false, startDay: "2027-01-05", startTime: "10:00", endDay: "2027-01-05", endTime: "11:00" };
const timing: EventTiming = {
  isAllDay: false,
  startDate: null,
  endDate: null,
  timezone: "UTC",
  startsAt: START,
  endsAt: new Date("2027-01-04T11:00:00Z"),
};
const daily = { isAllDay: false, startsAt: START, timezone: "UTC", rrule: "FREQ=DAILY", rruleUntilAt: null };
const plan = { day: "2027-01-05", time: "09:00", minutes: 60 as const, timeZone: "UTC" };
const file = parseOk(vcalendar(vevent("UID:essay", "SUMMARY:Essay", "DTSTART:20270110")));

const lecture = parseOk(vcalendar(vevent("UID:lecture", "SUMMARY:Lecture", "DTSTART:20270104T100000Z", "RRULE:FREQ=DAILY")));

const newTask = () =>
  createTask(userId, {
    title: "Essay", descriptionMd: "", priority: "none", dueDate: null, dueAt: null, tagIds: [], checklist: [],
  });
const newEvent = () => createOwnEvent(userId, texts, timing);

/**
 * What reads something first and then writes what follows from it, by the lock that it takes. None of
 * them may get past that lock while another request has it. The ids don't have to exist for that.
 */
const LOCKED: Record<Parameters<typeof lockForUser>[1], Record<string, () => Promise<unknown>>> = {
  tasks: {
    createTask: newTask,
    moveTask: () => moveTask(userId, randomUUID(), { status: "done", afterId: null }),
    createTaskFromEvent: () => createTaskFromEvent(userId, randomUUID()),
  },
  journal: { createJournalEntry: () => createJournalEntry(userId, randomUUID(), "2027-01-04", { bodyMd: "Text", entryType: "freeform", moodLevel: null }) },
  calendar: {
    createTaskFromEvent: () => createTaskFromEvent(userId, randomUUID()),
    updateCalendar: () => updateCalendar(userId, randomUUID(), file, { update: new Set(), restore: new Set() }),
    deleteEvent: () => deleteEvent(userId, randomUUID()),
    deleteOccurrence: () => deleteOccurrence(userId, randomUUID(), "2027-01-07T10:00:00.000Z"),
    updateOwnEvent: () => updateOwnEvent(userId, randomUUID(), "", texts, when, NO_REPEAT, "UTC"),
    updateOwnOccurrence: () => updateOwnOccurrence(userId, randomUUID(), "", "", texts, when, "UTC"),
  },
  reminders: { createReminder: () => createReminder(userId, "Water", daily, false, NOW) },
  flashcards: {
    createCard: () => createCard(userId, randomUUID(), randomUUID(), { frontMd: "Front", backMd: "Back" }),
    createQuiz: () => createQuiz(userId, randomUUID(), { title: "Midterm", deckId: null, count: 1 }),
    createQuestion: () => createQuestion(userId, randomUUID(), randomUUID(), { kind: "choice", questionMd: "Which?", options: [] }),
    startAttempt: () => startAttempt(userId, randomUUID()),
  },
};
const cases = Object.entries(LOCKED).flatMap(([scope, queries]) =>
  Object.entries(queries).map(([name, run]) => ({ scope: scope as keyof typeof LOCKED, name, run })),
);

it.each(cases)("$name waits for the lock on $scope", async ({ scope, run }) => {
  await collide((tx) => lockForUser(tx, scope, userId), run);
});

it("covers every query that takes a lock for a student", () => {
  const taken = readdirSync("db/queries").flatMap((name) => {
    const source = readFileSync(`db/queries/${name}`, "utf8");
    return [...source.matchAll(/^(?:export )?(?:async )?function (\w+)[^]*?^}/gm)].flatMap(([body, query]) =>
      [...body.matchAll(/lockForUser\(\w+, "(\w+)"/g)].map(([, scope]) => `${scope} ${query}`),
    );
  });
  expect(cases.map(({ scope, name }) => `${scope} ${name}`).sort()).toEqual(taken.sort());
});

describe("while another tab", () => {
  it("deletes the task, time planned for it is refused", async () => {
    const taskId = await newTask();
    const saved = await collide(
      (tx) => tx.delete(tasks).where(eq(tasks.id, taskId)),
      () => planWork(userId, taskId, plan),
    );
    expect(saved).toBe("missing");
  });

  it("removes planned time, a change to it is refused", async () => {
    const taskId = await newTask();
    await planWork(userId, taskId, plan);
    const [{ id }] = await listPlannedFor(userId, taskId);
    const saved = await collide(
      (tx) => tx.delete(taskDoBlocks).where(eq(taskDoBlocks.id, id)),
      () => changePlannedWork(userId, id, { ...plan, time: "15:00" }),
    );
    expect(saved).toBe("missing");
  });

  it("deletes an own event, no task is made from it", async () => {
    const id = await newEvent();
    const saved = await collide(
      (tx) => tx.delete(calendarEvents).where(eq(calendarEvents.id, id)),
      () => createTaskFromEvent(userId, id),
    );
    expect(saved).toBe("unavailable");
  });

  it("deletes an imported event, no task is made from it", async () => {
    await importNewCalendar(userId, { name: "Biology", colorToken: "info" }, file.events);
    const [{ id }] = await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId));
    const saved = await collide(
      (tx) => tx.update(calendarEvents).set({ deletedAt: NOW }).where(eq(calendarEvents.id, id)),
      () => createTaskFromEvent(userId, id),
    );
    expect(saved).toBe("unavailable");
  });

  it("saves a reminder, an edit of the old one is refused", async () => {
    const id = (await createReminder(userId, "Water", daily, false, new Date("2027-01-01T00:00Z")))!;
    const [{ version }] = await listReminders(userId, NOW);
    const saved = await collide(
      (tx) => tx.update(reminders).set({ title: "From the other tab" }).where(eq(reminders.id, id)),
      () => updateReminder(userId, id, version, "From this tab", daily, false, NOW),
    );
    expect(saved).toBe("changed");
  });

  it("marks a later time as done, an earlier one doesn't take that back", async () => {
    const id = (await createReminder(userId, "Water", daily, false, new Date("2027-01-01T00:00Z")))!;
    await collide(
      (tx) => tx.update(reminders).set({ doneUntil: START }).where(eq(reminders.id, id)),
      () => finishReminder(userId, id, new Date("2027-01-03T10:00:00Z"), NOW),
    );
    const [saved] = await db.select().from(reminders).where(eq(reminders.id, id));
    expect(saved.doneUntil).toEqual(START);
  });

  it("finishes the next time of a reminder, Undo of the one before does nothing", async () => {
    const id = (await createReminder(userId, "Water", daily, false, new Date("2027-01-01T00:00Z")))!;
    const before = new Date("2027-01-03T10:00:00Z");
    for (const due of [before, START]) await finishReminder(userId, id, due, NOW);
    expect(await unfinishReminder(userId, id, before)).toBe(false);
    expect((await db.select().from(reminders).where(eq(reminders.id, id)))[0].doneUntil).toEqual(START);
  });

  it("has deleted an event or a date, a change to it is refused", async () => {
    await importNewCalendar(userId, { name: "Biology", colorToken: "info" }, lecture.events);
    const [{ id }] = await db.select().from(calendarEvents).where(eq(calendarEvents.userId, userId));
    await deleteEvent(userId, id);
    expect(await deleteOccurrence(userId, id, "2027-01-07T10:00:00.000Z")).toBe("missing");

    const series = await createOwnEvent(userId, texts, timing, { rrule: "FREQ=DAILY", rruleUntilAt: null });
    const { version } = (await getOwnEvent(userId, series))!;
    expect(await updateOwnOccurrence(userId, series, "2027-01-05T10:00:00.000Z", version, texts, when, "UTC")).toBe("saved");
    const changed = eq(calendarEvents.masterEventId, series);
    const [date] = await db.select().from(calendarEvents).where(changed);
    const old = (await getOwnEvent(userId, date.id))!.version;
    await deleteEvent(userId, date.id);
    expect(await updateOwnEvent(userId, date.id, old, texts, when, NO_REPEAT, "UTC")).toBe("missing");
  });

  it("ends the focus session, the notes written here are still saved", async () => {
    const plan = { taskId: null, plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: null };
    const { id } = (await startFocusSession(userId, plan, START)).session;
    await collide(
      (tx) => tx.update(focusSessions).set({ status: "completed", endedAt: START }).where(eq(focusSessions.id, id)),
      () => endFocusSession(userId, id, { stoppingPointNote: "Page 4", nextActionNote: null, scratchpadMd: "" }, NOW),
    );
    const [saved] = await db.select().from(focusSessions).where(eq(focusSessions.id, id));
    expect(saved).toMatchObject({ status: "completed", stoppingPointNote: "Page 4" });
  });

  it("changes an own event, an edit of the old one is refused", async () => {
    const id = await newEvent();
    const { version } = (await getOwnEvent(userId, id))!;
    const saved = await collide(
      async (tx) => {
        await lockForUser(tx, "calendar", userId);
        await tx.update(calendarEvents).set({ title: "From the other tab" }).where(eq(calendarEvents.id, id));
      },
      () => updateOwnEvent(userId, id, version, texts, when, NO_REPEAT, "UTC"),
    );
    expect(saved).toBe("changed");
  });
});

describe("a journal entry whose task or session is deleted at the same moment", () => {
  const draft = { bodyMd: "Text", entryType: "freeform" as const, moodLevel: null };

  it("is saved without the task", async () => {
    const taskId = await newTask();
    const id = randomUUID();
    await saveJournalEntry(userId, id, 0, { ...draft, taskId }, "2027-01-04");
    const answer = await collide(
      (tx) => tx.delete(tasks).where(eq(tasks.id, taskId)),
      () => saveJournalEntry(userId, id, 2, { ...draft, bodyMd: "More", taskId }),
    );
    expect(answer).toEqual({ status: "saved", version: 3 });
    expect((await getJournalEntry(userId, id))?.draft).toEqual({ ...draft, bodyMd: "More", taskId: null });
  });

  it("is created without the session", async () => {
    const [{ id: sessionId }] = await db
      .insert(focusSessions)
      .values({ userId, mode: "pomodoro", status: "completed" })
      .returning({ id: focusSessions.id });
    const id = randomUUID();
    const answer = await collide(
      (tx) => tx.delete(focusSessions).where(eq(focusSessions.id, sessionId)),
      () => saveJournalEntry(userId, id, 0, draft, "2027-01-04", sessionId),
    );
    expect(answer).toEqual({ status: "saved", version: 2 });
    expect((await getJournalEntry(userId, id))?.focusSession).toBeNull();
  });
});
