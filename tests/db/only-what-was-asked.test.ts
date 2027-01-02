import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { getTableColumns, getTableName, inArray, is, sql, type Column } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, expect, it } from "vitest";

import { db } from "@/db";
import * as calendar from "@/db/queries/calendar";
import * as imports from "@/db/queries/calendar-import";
import * as deleted from "@/db/queries/deleted";
import * as flashcards from "@/db/queries/flashcards";
import * as focus from "@/db/queries/focus";
import * as focusHistory from "@/db/queries/focus-history";
import * as journal from "@/db/queries/journal";
import * as folders from "@/db/queries/note-folders";
import * as notes from "@/db/queries/notes";
import * as ownEvents from "@/db/queries/own-events";
import * as ownReminders from "@/db/queries/own-reminders";
import * as plans from "@/db/queries/planned-work";
import * as profiles from "@/db/queries/profiles";
import * as morning from "@/db/queries/reminders";
import * as attempts from "@/db/queries/quiz-attempts";
import * as quizzes from "@/db/queries/quizzes";
import * as tags from "@/db/queries/tags";
import * as tasks from "@/db/queries/tasks";
import * as schema from "@/db/schema";
import { NO_REPEAT, type Repeat } from "@/lib/calendar/repeat";
import type { EventTiming } from "@/lib/ics/types";

import { parseOk, vcalendar, vevent } from "../ics/helpers";
import { blankEntry, blankNote } from "../blank-documents";
import { testUserFactory } from "../users";

/**
 * A query that forgets part of its filter still does what was asked, and more: it deletes every
 * calendar instead of one. A test with a single row can't see that. Here two students have two of
 * everything, and every row of both is compared before and after each query that writes.
 */

const createUser = testUserFactory();
const NOW = new Date("2027-01-04T12:00:00Z");
const NOON = new Date("2027-01-04T10:00:00Z");
const texts = (title: string) => ({ title, description: null, url: null });
const timing: EventTiming = {
  isAllDay: false, startDate: null, endDate: null, timezone: "UTC",
  startsAt: NOON, endsAt: new Date("2027-01-04T11:00:00Z"),
};
const DAILY: Repeat = { kind: "daily", days: [], until: "" };
const at = (day: string, time = "10:00", endTime = "11:00") => ({ isAllDay: false, startDay: day, startTime: time, endDay: day, endTime });
const plan = (day: string) => ({ day, time: "09:00", minutes: 60 as const, timeZone: "UTC" });
const reminderTimes = { isAllDay: false, startsAt: NOON, timezone: "UTC", rrule: "FREQ=DAILY", rruleUntilAt: null };
const form = (title: string, extra: Partial<tasks.TaskInput> = {}): tasks.TaskInput => ({
  title, descriptionMd: "", priority: "none", dueDate: "2027-01-10", dueAt: null, tagIds: [], checklist: [], ...extra,
});
const ask = (questionMd: string) => ({ kind: "choice" as const, questionMd, options: [{ textMd: "Yes", isCorrect: true }, { textMd: "No", isCorrect: false }] });
const side = (front: string) => ({ frontMd: front, backMd: "Back" });

/** The same UIDs in both calendars, as when a student uploads the files of two terms or schools. */
const file = (n: number, day = "20270110") =>
  parseOk(
    vcalendar(
      vevent("UID:essay", `SUMMARY:Essay ${n}`, `DTSTART:${day}`),
      vevent("UID:quiz", `SUMMARY:Quiz ${n}`, "DTSTART:20270110"),
      vevent("UID:lecture", `SUMMARY:Lecture ${n}`, "DTSTART:20270104T100000Z", "RRULE:FREQ=DAILY"),
      vevent("UID:lecture", `SUMMARY:Lecture ${n} moved`, "DTSTART:20270106T150000Z", "RECURRENCE-ID:20270106T100000Z"),
    ),
  );

/** Two of everything. The numbers are part of the names, so the results below can be read. */
async function fill(userId: string) {
  await profiles.getOrCreateProfile(userId, { role: "student", timezone: "UTC" });
  await morning.setMorningEmail(userId, true);
  const each = async <T>(make: (n: number) => Promise<T>) => [await make(1), await make(2)];
  const eventId = async (title: string) =>
    (await db.select().from(schema.calendarEvents).where(inArray(schema.calendarEvents.userId, [userId]))).find((row) => row.title === title)!.id;

  const tagIds = (await each((n) => tags.createTag(userId, { name: `Tag ${n}`, colorToken: "info" }))).map((tag) => tag!.id);
  const taskIds = await each((n) =>
    tasks.createTask(userId, form(`Task ${n}`, { tagIds, checklist: [1, 2].map((step) => ({ title: `Step ${n}.${step}`, isCompleted: false })) })),
  );
  const archivedIds = await each((n) => tasks.createTask(userId, form(`Archived ${n}`)));
  for (const id of archivedIds) await tasks.archiveTask(userId, id);
  for (const id of [...taskIds, ...taskIds]) await plans.planWork(userId, id, plan("2027-01-05"));

  const calendarIds = await each(async (n) => (await imports.importNewCalendar(userId, { name: `Calendar ${n}`, colorToken: "info" }, file(n).events))!);
  const essayIds = [await eventId("Essay 1"), await eventId("Essay 2")];
  for (const id of essayIds) await calendar.createTaskFromEvent(userId, id);

  const seriesIds = await each((n) => ownEvents.createOwnEvent(userId, texts(`Series ${n}`), timing, { rrule: "FREQ=DAILY", rruleUntilAt: null }));
  for (const [index, id] of seriesIds.entries()) {
    const { version } = (await ownEvents.getOwnEvent(userId, id))!;
    await ownEvents.updateOwnOccurrence(userId, id, "2027-01-06T10:00:00.000Z", version, texts(`Series ${index + 1} moved`), at("2027-01-06", "15:00", "16:00"), "UTC");
  }
  const eventIds = await each((n) => ownEvents.createOwnEvent(userId, texts(`Event ${n}`), timing));
  for (const id of eventIds) await calendar.createTaskFromEvent(userId, id);

  const folderIds = (await each((n) => folders.createNoteFolder(userId, `Folder ${n}`))).map((folder) => folder!.id);
  const lectureIds = [await eventId("Lecture 1"), await eventId("Lecture 2")];
  for (const id of [...seriesIds, ...lectureIds]) await calendar.createTaskFromEvent(userId, id, "2027-01-08T10:00:00.000Z");

  const noteIds = await each(() => blankNote(userId));
  for (const [index, id] of noteIds.entries()) await notes.saveNote(userId, id, 1, { title: `Note ${index + 1}`, bodyMd: "" });
  for (const [index, id] of noteIds.entries()) await notes.organizeNote(userId, id, { folderId: folderIds[index] });
  const entryIds = await each((n) => blankEntry(userId, `2027-01-0${n}`));
  const reminderIds = (await each((n) => ownReminders.createReminder(userId, `Reminder ${n}`, reminderTimes, false, new Date("2027-01-01T00:00Z")))).map((id) => id!);
  const [ended, active] = await each(async (n) => {
    const { session } = await focus.startFocusSession(userId, { taskId: taskIds[n - 1], plannedWorkMinutes: 25, plannedBreakMinutes: 5, plannedLongBreakMinutes: null }, NOON);
    if (n === 1) await focus.endFocusSession(userId, session.id, { stoppingPointNote: "Page 4", nextActionNote: null, scratchpadMd: "" }, NOON);
    return session.id;
  });
  const deckIds = await each(async (n) => {
    const id = randomUUID();
    await flashcards.createDeck(userId, id, `Deck ${n}`);
    return id;
  });
  const cardIds = await each(async (n) => {
    // Both decks have cards besides the one that is changed.
    for (const deck of [0, 1]) await flashcards.createCard(userId, deckIds[deck], randomUUID(), side(`Extra ${n}.${deck + 1}`));
    const id = randomUUID();
    await flashcards.createCard(userId, deckIds[0], id, side(`Card ${n}`));
    return id;
  });
  // Made from a deck, and with a question of its own.
  const quizIds = await each(async (n) => {
    const id = randomUUID();
    await quizzes.createQuiz(userId, id, { title: `Midterm ${n}`, deckId: deckIds[1], count: 1 });
    return id;
  });
  const questionIds = await each(async (n) => {
    const id = randomUUID();
    await quizzes.createQuestion(userId, quizIds[n - 1], id, ask(`Question ${n}`));
    return id;
  });
  // Both quizzes have an attempt that isn't finished. Each has two questions.
  const attemptIds = await each(async (n) => {
    const attempt = await attempts.startAttempt(userId, quizIds[n - 1]);
    if (typeof attempt === "string") throw new Error(attempt);
    return attempt.id;
  });
  const [quizId, lectureId] = [await eventId("Quiz 1"), lectureIds[0]];
  return { quizId, lectureId, tagIds, taskIds, archivedIds, calendarIds, seriesIds, eventIds, folderIds, noteIds, entryIds, reminderIds, ended, active, deckIds, cardIds, quizIds, questionIds, attemptIds };
}
type Account = Awaited<ReturnType<typeof fill>>;

let userA: string;
let userB: string;
let a: Account;

beforeEach(async () => {
  [userA, userB] = [await createUser(), await createUser()];
  a = await fill(userA);
  await fill(userB);
});

type Row = Record<string, unknown>;
const TABLES = Object.values(schema)
  .filter((value) => is(value, PgTable))
  .map((table) => ({
    table: table as PgTable,
    name: getTableName(table),
    userId: (getTableColumns(table) as Record<string, Column>).userId,
  }))
  .filter(({ name, userId }) => userId && !["session", "account"].includes(name));

/** Every row of both students. */
async function everything() {
  const rows = new Map<string, { table: string; row: Row }>();
  for (const { table, name, userId } of TABLES) {
    for (const row of (await db.select().from(table).where(inArray(userId, [userA, userB]))) as Row[]) {
      const id = row.id ?? [row.userId, row.taskId, row.tagId, row.attemptId, row.position].join();
      rows.set(`${name} ${id}`, { table: name, row });
    }
  }
  return rows;
}

/** Chance picks the cards that a quiz asks for. */
const questionName = ({ questionMd }: Row) => questionMd && String(questionMd).replace(/Extra .*/, "from a card");

/** "+" for a new row, "-" for one that is gone, and "~" with the columns that changed. */
async function changesOf(run: () => Promise<unknown>) {
  const before = await everything();
  await run();
  const after = await everything();

  const titles = new Map<unknown, unknown>();
  for (const { row } of [...after.values(), ...before.values()]) {
    titles.set(row.id, row.title || row.name || row.frontMd || questionName(row) || (row.entryNumber ? `Entry ${row.entryNumber}` : row.status));
  }
  const nameOf = ({ table, row }: { table: string; row: Row }) => {
    const names = [row.id, row.taskId, row.tagId].map((id) => id && titles.get(id)).filter(Boolean);
    if (table === "quiz_attempts") names[0] = `of ${titles.get(row.quizId)}`;
    if (table === "quiz_attempt_responses") names.push(questionName(row));
    return [table, row.userId === userB && "of User B", names.join(", ")].filter(Boolean).join(" ");
  };
  const changes: string[] = [];
  for (const [key, old] of before) {
    const now = after.get(key)?.row;
    if (!now) {
      changes.push(`- ${nameOf(old)}`);
      continue;
    }
    const columns = Object.keys(old.row).filter(
      (column) => column !== "updatedAt" && JSON.stringify(old.row[column]) !== JSON.stringify(now[column]),
    );
    if (columns.length > 0) changes.push(`~ ${nameOf(old)}: ${columns.join(", ")}`);
  }
  for (const [key, added] of after) if (!before.has(key)) changes.push(`+ ${nameOf(added)}`);
  return changes.sort();
}

type Write = {
  /** Always asks for a row of User A, whoever is calling. */
  run: (caller: string) => Promise<unknown>;
  /** What has to be so before. */
  before?: () => Promise<unknown>;
  changes: string[];
};
const firstStep = async () => (await tasks.getTaskDetails(userA, a.taskIds[0]))!.checklist[0].id;
const firstPlan = async () => (await plans.listPlannedFor(userA, a.taskIds[0]))[0].id;
const version = async (id: string, date?: string) => (await ownEvents.getOwnEvent(userA, id, date))!.version;
const reminderVersion = async () =>
  (await ownReminders.listReminders(userA, NOW)).find(({ id }) => id === a.reminderIds[0])!.version;
/** The questions are mixed, and there is one of each kind. */
const placeOf = async (kind: string) =>
  (await attempts.getAttempt(userA, a.quizIds[0], a.attemptIds[0]))!.questions.find((question) => question.kind === kind)!.position;
const questionVersion = async () =>
  (await quizzes.listQuestions(userA, a.quizIds[0])).find(({ id }) => id === a.questionIds[0])!.version;
const cardVersion = async () =>
  (await flashcards.listCards(userA, a.deckIds[0])).find(({ id }) => id === a.cardIds[0])!.version;
const later = { from: { dueDate: "2027-01-10", dueAt: null }, to: { dueDate: "2027-01-12", dueAt: null } };
const upload = (caller: string, newer: ReturnType<typeof file>, ...uids: string[]) =>
  imports.updateCalendar(caller, a.calendarIds[0], newer, { update: new Set(uids), restore: new Set() }, NOW);
const page9 = { stoppingPointNote: "Page 9", nextActionNote: null, scratchpadMd: "mean = 4.2" };

/** By the name of the query, and after a comma the special case. */
const WRITES: Record<string, Write> = {
  updateTask: {
    run: (caller) => tasks.updateTask(caller, a.taskIds[0], form("New title", { tagIds: [a.tagIds[1]] })),
    changes: [
      "- task_subtasks Step 1.1, Task 1",
      "- task_subtasks Step 1.2, Task 1",
      "- task_tags Task 1, Tag 1",
      "~ tasks Task 1: title",
    ],
  },
  setStepCompleted: {
    run: async (caller) => tasks.setStepCompleted(caller, a.taskIds[0], await firstStep(), true),
    changes: ["~ task_subtasks Step 1.1, Task 1: isCompleted"],
  },
  moveTask: {
    run: (caller) => tasks.moveTask(caller, a.taskIds[0], { status: "in_progress", afterId: null }),
    changes: ["~ tasks Task 1: status"],
  },
  changeTaskDue: {
    run: (caller) => tasks.changeTaskDue(caller, a.taskIds[0], later),
    changes: ["~ tasks Task 1: dueDate"],
  },
  changeTaskDues: {
    run: (caller) => tasks.changeTaskDues(caller, [{ taskId: a.taskIds[0], ...later }]),
    changes: ["~ tasks Task 1: dueDate"],
  },
  archiveTask: {
    run: (caller) => tasks.archiveTask(caller, a.taskIds[0]),
    changes: ["~ tasks Task 1: archivedAt"],
  },
  unarchiveTask: {
    run: (caller) => tasks.unarchiveTask(caller, a.archivedIds[0]),
    changes: ["~ tasks Archived 1: archivedAt"],
  },
  deleteTask: {
    run: (caller) => tasks.deleteTask(caller, a.taskIds[0]),
    changes: [
      "- task_do_blocks Task 1",
      "- task_do_blocks Task 1",
      "- task_subtasks Step 1.1, Task 1",
      "- task_subtasks Step 1.2, Task 1",
      "- task_tags Task 1, Tag 1",
      "- task_tags Task 1, Tag 2",
      "- tasks Task 1",
      "~ focus_sessions completed, Task 1: taskId",
    ],
  },
  updateTag: {
    run: (caller) => tags.updateTag(caller, a.tagIds[0], { name: "New name", colorToken: "danger" }),
    changes: ["~ tags Tag 1: name, colorToken"],
  },
  deleteTag: {
    run: (caller) => tags.deleteTag(caller, a.tagIds[0]),
    changes: [
      "- tags Tag 1",
      "- task_tags Task 1, Tag 1",
      "- task_tags Task 2, Tag 1",
    ],
  },
  planWork: {
    run: (caller) => plans.planWork(caller, a.taskIds[0], plan("2027-01-08")),
    changes: ["+ task_do_blocks Task 1"],
  },
  changePlannedWork: {
    run: async (caller) => plans.changePlannedWork(caller, await firstPlan(), plan("2027-01-08")),
    changes: ["~ task_do_blocks Task 1: startsAt, endsAt"],
  },
  deletePlannedWork: {
    run: async (caller) => plans.deletePlannedWork(caller, await firstPlan()),
    changes: ["- task_do_blocks Task 1"],
  },
  updateCalendar: {
    run: (caller) => upload(caller, file(1, "20270115"), "essay", "quiz", "lecture"),
    changes: [
      "~ calendar_events Essay 1: startDate, endDate",
      "~ tasks Essay 1: dueDate",
    ],
  },
  "updateCalendar, with a series at another hour": {
    run: (caller) => {
      const { events, ...rest } = file(1);
      const later = new Date("2027-01-04T12:00:00Z");
      return upload(caller, { ...rest, events: events.map((event) => (event.rrule ? { ...event, startsAt: later, endsAt: later } as typeof event : event)) }, "lecture");
    },
    changes: [
      "~ calendar_events Lecture 1: startsAt, endsAt",
      "~ tasks Lecture 1: sourceOccurrenceKey, dueAt",
    ],
  },
  "updateCalendar, without an event": {
    run: (caller) => upload(caller, { ...file(1), events: [] }, "essay"),
    changes: [
      "- calendar_events Essay 1",
      "~ tasks Essay 1: sourceEventId",
    ],
  },
  "updateCalendar, without the series of a moved date": {
    run: (caller) => upload(caller, { ...file(1), events: file(1).events.filter(({ rrule }) => !rrule) }, "lecture"),
    changes: [
      "- calendar_events Lecture 1",
      "~ calendar_events Lecture 1 moved: masterEventId",
      "~ tasks Lecture 1: sourceEventId",
    ],
  },
  setCalendarVisible: {
    run: (caller) => imports.setCalendarVisible(caller, a.calendarIds[0], false),
    changes: ["~ calendar_sources Calendar 1: isVisible"],
  },
  editCalendar: {
    run: (caller) => imports.editCalendar(caller, a.calendarIds[0], { name: "New name", colorToken: "danger" }),
    changes: ["~ calendar_sources Calendar 1: name, colorToken"],
  },
  deleteCalendar: {
    run: (caller) => imports.deleteCalendar(caller, a.calendarIds[0]),
    changes: [
      "- calendar_events Essay 1",
      "- calendar_events Lecture 1",
      "- calendar_events Lecture 1 moved",
      "- calendar_events Quiz 1",
      "- calendar_sources Calendar 1",
      "~ tasks Essay 1: sourceEventId",
      "~ tasks Lecture 1: sourceEventId",
    ],
  },
  createTaskFromEvent: {
    run: (caller) => calendar.createTaskFromEvent(caller, a.quizId),
    changes: ["+ tasks Quiz 1"],
  },
  "createTaskFromEvent, one date of a series": {
    run: (caller) => calendar.createTaskFromEvent(caller, a.lectureId, "2027-01-07T10:00:00.000Z"),
    changes: ["+ tasks Lecture 1"],
  },
  deleteEvent: {
    run: (caller) => calendar.deleteEvent(caller, a.eventIds[0]),
    changes: [
      "- calendar_events Event 1",
      "~ tasks Event 1: sourceEventId",
    ],
  },
  "deleteEvent, a series": {
    run: (caller) => calendar.deleteEvent(caller, a.seriesIds[0]),
    changes: [
      "- calendar_events Series 1",
      "- calendar_events Series 1 moved",
      "~ tasks Series 1: sourceEventId",
    ],
  },
  "deleteEvent, an imported series": {
    run: (caller) => calendar.deleteEvent(caller, a.lectureId),
    changes: [
      "~ calendar_events Lecture 1 moved: deletedAt",
      "~ calendar_events Lecture 1: deletedAt",
    ],
  },
  deleteOccurrence: {
    run: (caller) => calendar.deleteOccurrence(caller, a.seriesIds[0], "2027-01-07T10:00:00.000Z"),
    changes: ["+ calendar_events Series 1"],
  },
  updateOwnEvent: {
    run: async (caller) =>
      ownEvents.updateOwnEvent(caller, a.eventIds[0], await version(a.eventIds[0]), texts("New title"), at("2027-01-09"), NO_REPEAT, "UTC"),
    changes: [
      "~ calendar_events Event 1: title, startsAt, endsAt",
      "~ tasks Event 1: dueAt",
    ],
  },
  "updateOwnEvent, a series that loses its moved date": {
    run: async (caller) =>
      ownEvents.updateOwnEvent(caller, a.seriesIds[0], await version(a.seriesIds[0]), texts("Series 1"), at("2027-01-04", "12:00", "13:00"), DAILY, "UTC"),
    changes: [
      "- calendar_events Series 1 moved",
      "~ calendar_events Series 1: startsAt, endsAt",
      "~ tasks Series 1: sourceOccurrenceKey, dueAt",
    ],
  },
  updateOwnOccurrence: {
    run: async (caller) => {
      const date = "2027-01-08T10:00:00.000Z";
      return ownEvents.updateOwnOccurrence(caller, a.seriesIds[0], date, await version(a.seriesIds[0], date), texts("Once"), at("2027-01-08", "15:00", "16:00"), "UTC");
    },
    changes: ["+ calendar_events Once", "~ tasks Series 1: dueAt"],
  },
  saveNote: {
    run: (caller) => notes.saveNote(caller, a.noteIds[0], 2, { title: "New title", bodyMd: "Text" }),
    changes: ["~ notes Note 1: title, excerpt, bodyMd, contentVersion, wordCount, lastEditedAt"],
  },
  organizeNote: {
    run: (caller) => notes.organizeNote(caller, a.noteIds[0], { folderId: null, isPinned: true, isArchived: true }),
    changes: ["~ notes Note 1: folderId, pinnedAt, archivedAt"],
  },
  "organizeNote, only one thing": {
    run: (caller) => notes.organizeNote(caller, a.noteIds[0], { isPinned: true }),
    changes: ["~ notes Note 1: pinnedAt"],
  },
  renameNoteFolder: {
    run: (caller) => folders.renameNoteFolder(caller, a.folderIds[0], "New name"),
    changes: ["~ note_folders Folder 1: name"],
  },
  deleteNoteFolder: {
    run: (caller) => folders.deleteNoteFolder(caller, a.folderIds[0]),
    changes: [
      "- note_folders Folder 1",
      "~ notes Note 1: folderId",
    ],
  },
  deleteNote: {
    run: (caller) => notes.deleteNote(caller, a.noteIds[0]),
    changes: ["~ notes Note 1: deletedAt"],
  },
  restoreNote: {
    before: () => notes.deleteNote(userA, a.noteIds[0]),
    run: (caller) => notes.restoreNote(caller, a.noteIds[0]),
    changes: ["~ notes Note 1: deletedAt"],
  },
  saveJournalEntry: {
    run: (caller) => journal.saveJournalEntry(caller, a.entryIds[0], 1, { bodyMd: "Text", entryType: "freeform", moodLevel: 3 }),
    changes: ["~ journal_entries Entry 1: moodLevel, bodyMd, contentVersion, wordCount"],
  },
  "saveJournalEntry, about a task": {
    run: (caller) => journal.saveJournalEntry(caller, a.entryIds[0], 1, { bodyMd: "", entryType: "freeform", moodLevel: null, taskId: a.taskIds[0] }),
    changes: ["~ journal_entries Entry 1: taskId, contentVersion"],
  },
  deleteJournalEntry: {
    run: (caller) => journal.deleteJournalEntry(caller, a.entryIds[0]),
    changes: ["~ journal_entries Entry 1: deletedAt"],
  },
  restoreJournalEntry: {
    before: () => journal.deleteJournalEntry(userA, a.entryIds[0]),
    run: (caller) => journal.restoreJournalEntry(caller, a.entryIds[0]),
    changes: ["~ journal_entries Entry 1: deletedAt"],
  },
  updateReminder: {
    run: async (caller) =>
      ownReminders.updateReminder(caller, a.reminderIds[0], await reminderVersion(), "New title", reminderTimes, true, NOW),
    changes: ["~ reminders Reminder 1: title, byEmail, nextEmailAt"],
  },
  finishReminder: {
    run: (caller) => ownReminders.finishReminder(caller, a.reminderIds[0], NOON, NOW),
    changes: ["~ reminders Reminder 1: doneUntil"],
  },
  unfinishReminder: {
    run: (caller) => ownReminders.unfinishReminder(caller, a.reminderIds[0], NOON),
    before: async () => {
      for (const id of a.reminderIds) await ownReminders.finishReminder(userA, id, NOON, NOW);
    },
    changes: ["~ reminders Reminder 1: doneUntil"],
  },
  deleteReminder: {
    run: (caller) => ownReminders.deleteReminder(caller, a.reminderIds[0]),
    changes: ["- reminders Reminder 1"],
  },
  pauseFocusSession: {
    run: (caller) => focus.pauseFocusSession(caller, a.active, NOW),
    changes: ["~ focus_sessions running, Task 2: status, pausedAt"],
  },
  resumeFocusSession: {
    run: (caller) => focus.resumeFocusSession(caller, a.active, NOW),
    before: () => focus.pauseFocusSession(userA, a.active, NOON),
    changes: ["~ focus_sessions paused, Task 2: status, phaseStartedAt, pausedAt"],
  },
  completeFocusPhase: {
    run: (caller) => focus.completeFocusPhase(caller, a.active, NOW),
    changes: ["~ focus_sessions running, Task 2: currentPhase, phaseStartedAt, completedWorkPhases, actualWorkSeconds"],
  },
  deleteFocusSession: {
    run: (caller) => focusHistory.deleteFocusSession(caller, a.ended),
    changes: ["- focus_sessions completed, Task 1"],
  },
  recordFocusActivity: {
    before: () => db.execute(sql`UPDATE focus_sessions SET mode = 'flowtime', last_active_at = ${NOON}, planned_work_minutes = NULL, planned_break_minutes = NULL WHERE id = ${a.active}`),
    run: (caller) => focus.recordFocusActivity(caller, a.active, NOW),
    changes: ["~ focus_sessions running, Task 2: lastActiveAt"],
  },
  finishFocusPhase: {
    run: (caller) => focus.finishFocusPhase(caller, a.active, NOON, NOW),
    changes: ["~ focus_sessions running, Task 2: currentPhase, phaseStartedAt, completedWorkPhases, actualWorkSeconds"],
  },
  endFocusSession: {
    run: (caller) => focus.endFocusSession(caller, a.active, page9, NOW),
    changes: ["~ focus_sessions running, Task 2: status, currentPhase, phaseStartedAt, actualWorkSeconds, scratchpadMd, stoppingPointNote, endedAt"],
  },
  "endFocusSession, one that has ended already": {
    run: (caller) => focus.endFocusSession(caller, a.ended, page9, NOW),
    changes: ["~ focus_sessions completed, Task 1: scratchpadMd, stoppingPointNote"],
  },
  saveFocusScratchpad: {
    run: (caller) => focus.saveFocusScratchpad(caller, a.active, "mean = 4.2"),
    changes: ["~ focus_sessions running, Task 2: scratchpadMd"],
  },
  linkFocusTask: {
    run: (caller) => focus.linkFocusTask(caller, a.active, a.taskIds[0]),
    changes: ["~ focus_sessions running, Task 2: taskId"],
  },
  renameDeck: {
    run: (caller) => flashcards.renameDeck(caller, a.deckIds[0], "New name"),
    changes: ["~ flashcard_decks Deck 1: name"],
  },
  deleteDeck: {
    run: (caller) => flashcards.deleteDeck(caller, a.deckIds[0]),
    changes: [
      "- flashcard_decks Deck 1",
      "- flashcards Card 1",
      "- flashcards Card 2",
      "- flashcards Extra 1.1",
      "- flashcards Extra 2.1",
    ],
  },
  createCard: {
    run: (caller) => flashcards.createCard(caller, a.deckIds[0], randomUUID(), side("New card")),
    changes: ["+ flashcards New card"],
  },
  "createCard, the second try": {
    run: (caller) => flashcards.createCard(caller, a.deckIds[0], a.cardIds[0], side("New text")),
    changes: ["~ flashcards Card 1: frontMd"],
  },
  updateCard: {
    run: async (caller) => flashcards.updateCard(caller, a.cardIds[0], await cardVersion(), side("New text")),
    changes: ["~ flashcards Card 1: frontMd"],
  },
  deleteCard: {
    run: (caller) => flashcards.deleteCard(caller, a.cardIds[0]),
    changes: ["- flashcards Card 1"],
  },
  "deleteDeck, with quizzes made from it": {
    before: () => quizzes.createQuiz(userA, randomUUID(), { title: "Other deck", deckId: a.deckIds[0], count: 1 }),
    run: (caller) => flashcards.deleteDeck(caller, a.deckIds[1]),
    changes: [
      "- flashcard_decks Deck 2",
      "- flashcards Extra 1.2",
      "- flashcards Extra 2.2",
      "~ quiz_questions from a card: flashcardId",
      "~ quiz_questions from a card: flashcardId",
      "~ quizzes Midterm 1: deckId",
      "~ quizzes Midterm 2: deckId",
    ],
  },
  createQuiz: {
    run: (caller) => quizzes.createQuiz(caller, randomUUID(), { title: "New quiz", deckId: a.deckIds[1], count: 1 }),
    changes: ["+ quiz_questions from a card", "+ quizzes New quiz"],
  },
  renameQuiz: {
    run: (caller) => quizzes.renameQuiz(caller, a.quizIds[0], "New title"),
    changes: ["~ quizzes Midterm 1: title"],
  },
  deleteQuiz: {
    run: (caller) => quizzes.deleteQuiz(caller, a.quizIds[0]),
    changes: [
      "- quiz_attempt_responses Question 1",
      "- quiz_attempt_responses from a card",
      "- quiz_attempts of Midterm 1",
      "- quiz_questions Question 1",
      "- quiz_questions from a card",
      "- quizzes Midterm 1",
    ],
  },
  createQuestion: {
    run: (caller) => quizzes.createQuestion(caller, a.quizIds[0], randomUUID(), ask("New question")),
    changes: ["+ quiz_questions New question"],
  },
  "createQuestion, the second try": {
    run: (caller) => quizzes.createQuestion(caller, a.quizIds[0], a.questionIds[0], ask("New text")),
    changes: ["~ quiz_questions Question 1: questionMd"],
  },
  updateQuestion: {
    run: async (caller) => quizzes.updateQuestion(caller, a.questionIds[0], await questionVersion(), ask("New text")),
    changes: ["~ quiz_questions Question 1: questionMd"],
  },
  deleteQuestion: {
    run: (caller) => quizzes.deleteQuestion(caller, a.questionIds[0]),
    changes: ["- quiz_questions Question 1", "~ quiz_attempt_responses Question 1: questionId"],
  },
  startAttempt: {
    before: () => attempts.finishAttempt(userA, a.attemptIds[0], NOW),
    run: (caller) => attempts.startAttempt(caller, a.quizIds[0]),
    changes: [
      "+ quiz_attempt_responses Question 1",
      "+ quiz_attempt_responses from a card",
      "+ quiz_attempts of Midterm 1",
    ],
  },
  answerQuestion: {
    run: async (caller) => attempts.answerQuestion(caller, a.attemptIds[0], await placeOf("choice"), { chosen: [0] }, NOW),
    changes: ["~ quiz_attempt_responses Question 1: chosen, isCorrect, answeredAt"],
  },
  "answerQuestion, the last one": {
    before: async () => attempts.answerQuestion(userA, a.attemptIds[0], await placeOf("choice"), { chosen: [0] }, NOW),
    run: async (caller) => attempts.answerQuestion(caller, a.attemptIds[0], await placeOf("self_check"), { knewIt: true }, NOW),
    changes: [
      "~ quiz_attempt_responses from a card: chosen, isCorrect, answeredAt",
      "~ quiz_attempts of Midterm 1: finishedAt, correctCount",
    ],
  },
  deleteAttempt: {
    run: (caller) => attempts.deleteAttempt(caller, a.attemptIds[0]),
    changes: [
      "- quiz_attempt_responses Question 1",
      "- quiz_attempt_responses from a card",
      "- quiz_attempts of Midterm 1",
    ],
  },
  finishAttempt: {
    run: (caller) => attempts.finishAttempt(caller, a.attemptIds[0], NOW),
    changes: ["~ quiz_attempts of Midterm 1: finishedAt, correctCount"],
  },
};

it.each(Object.entries(WRITES))("%s changes only what it was asked to, and nothing for User B", async (_, write) => {
  await write.before?.();
  expect(await changesOf(() => write.run(userB))).toEqual([]);
  expect(await changesOf(() => write.run(userA))).toEqual(write.changes);
});

it("a setting changes for one student", async () => {
  expect(await changesOf(() => profiles.updateTimezone(userA, "Asia/Tokyo"))).toEqual(["~ user_profiles: timezone"]);
  const lengths = { plannedWorkMinutes: 50, plannedBreakMinutes: 10, plannedLongBreakMinutes: null };
  expect(await changesOf(() => profiles.updateFocusLengths(userA, lengths))).toEqual([
    "~ user_profiles: focusWorkMinutes, focusBreakMinutes, focusLongBreakMinutes",
  ]);
  expect(await changesOf(() => morning.setMorningEmail(userA, false))).toEqual(["~ user_profiles: morningEmail"]);
});

it("only the student's own rows that were deleted more than a day ago are removed", async () => {
  const theirs = async () => (await db.select().from(schema.notes).where(inArray(schema.notes.userId, [userB])))[0].id;
  await notes.deleteNote(userA, a.noteIds[0]);
  await notes.deleteNote(userB, await theirs());
  await journal.deleteJournalEntry(userA, a.entryIds[1]);

  const hours = (n: number) => new Date(Date.now() + n * 60 * 60 * 1000);
  expect(await changesOf(() => deleted.removeOldDeleted(userA, "notes", hours(23)))).toEqual([]);
  expect(await changesOf(() => deleted.makeRoom(userA, "notes"))).toEqual([]);
  expect(await changesOf(() => deleted.removeOldDeleted(userA, "notes", hours(25)))).toEqual(["- notes Note 1"]);
  expect(await changesOf(() => deleted.removeOldDeleted(userA, "journal entries", hours(25)))).toEqual([
    "- journal_entries Entry 2",
  ]);
});

/** Queries that write but take no row of a student, and where they are tested. */
const EXCEPTIONS: Record<string, string> = {
  updateTimezone: "above",
  updateFocusLengths: "above",
  setMorningEmail: "above",
  turnOffMorningEmail: "tests/reminders/job.test.ts",
  claimMornings: "tests/reminders/job.test.ts",
  releaseMornings: "tests/reminders/job.test.ts",
  claimReminderEmails: "tests/reminders/email-job.test.ts",
  releaseReminderEmails: "tests/reminders/email-job.test.ts",
  getImportedEvents: "only reads",
  searchNotes: "only reads, in a transaction that can't write",
  getActiveFocusSession: "only ends a session that is too old, tests/focus/queries.test.ts",
  insertTask: "only adds, a part of createTask",
  createTask: "only adds",
  createTag: "only adds",
  createNoteFolder: "only adds",
  createDeck: "only adds, or renames through renameDeck",
  createJournalEntry: "only adds",
  removeOldDeleted: "above",
  makeRoom: "tests/notes/undo-delete.test.ts",
  createOwnEvent: "only adds",
  createReminder: "only adds",
  importNewCalendar: "only adds",
  startFocusSession: "only adds",
  getOrCreateProfile: "only adds",
  deletePendingSignUps: "tests/auth/password.test.ts",
  markEmailDown: "no student's row",
  markEmailWorking: "no student's row",
  takeAttempt: "no student's row",
  giveBackAttempt: "no student's row",
};

it("covers every query that writes", () => {
  const writing = readdirSync("db/queries").flatMap((name) => {
    const source = readFileSync(`db/queries/${name}`, "utf8");
    return [...source.matchAll(/^export (?:async )?function (\w+)[^]*?^}/gm)]
      .filter(([body]) => /\.(insert|update|delete)\(|\.transaction\(|\bchange(Due|ActiveSession)\(/.test(body))
      .map(([, query]) => query);
  });
  const listed = [...Object.keys(WRITES).map((name) => name.split(",")[0]), ...Object.keys(EXCEPTIONS)];
  expect(writing.sort()).toEqual([...new Set(listed)].sort());
});
