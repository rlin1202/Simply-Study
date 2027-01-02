import { createHash } from "node:crypto";

import {
  calendarEvents,
  calendarSources,
  flashcardDecks,
  flashcards,
  focusSessions,
  journalEntries,
  noteFolders,
  notes,
  quizAttemptResponses,
  quizAttempts,
  quizQuestions,
  quizzes,
  reminders,
  tags,
  taskDoBlocks,
  tasks,
  taskSubtasks,
  taskTags,
} from "@/db/schema";
import { startOfWeek, toDate, toDayNumber } from "@/lib/calendar/days";
import { toRule, type Repeat } from "@/lib/calendar/repeat";
import { TimeZones } from "@/lib/ics/time";
import type { EventTiming } from "@/lib/ics/types";
import { dayIn } from "@/lib/journal/day";
import { keyBetween } from "@/lib/tasks/position";
import { countWords, excerptOf } from "@/lib/text/markdown";

/*
 * The students that `pnpm db:seed` creates in a local database. All of this is made up.
 *
 * Nothing here may send an email: `morning_email` and `by_email` stay off, because a computer with
 * Gmail settings would really send it.
 */

/** Every table with rows of a student. Parents come before the rows that point at them. */
export const SEEDED_TABLES = {
  tags,
  calendarSources,
  calendarEvents,
  tasks,
  taskSubtasks,
  taskTags,
  taskDoBlocks,
  noteFolders,
  notes,
  focusSessions,
  journalEntries,
  reminders,
  flashcardDecks,
  flashcards,
  quizzes,
  quizQuestions,
  quizAttempts,
  quizAttemptResponses,
};
type Tables = typeof SEEDED_TABLES;

/** Without `userId`, which is added when the rows are saved, so no row can get the wrong owner. */
type Row<K extends keyof Tables> = Omit<Tables[K]["$inferInsert"], "userId">;
export type StudentRows = { [K in keyof Tables]: Row<K>[] };

export type Student = {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  about: string;
  /** Null for a student who has never opened the app. It then takes the browser's timezone. */
  timezone: string | null;
  rows: (now: Date) => Partial<StudentRows>;
};

/** Reads days and times on the student's own clock, counted from today. */
function clockOf(timeZone: string, now: Date) {
  const zones = new TimeZones();
  const today = toDayNumber(dayIn(timeZone, now));
  const day = (offset: number) => toDate(today + offset);
  const at = (offset: number, time: string) => zones.toInstant(Date.parse(`${day(offset)}T${time}Z`), timeZone);

  const timed = (offset: number, start: string, end: string): EventTiming => ({
    isAllDay: false,
    startsAt: at(offset, start),
    endsAt: at(offset, end),
    timezone: timeZone,
    startDate: null,
    endDate: null,
  });
  /** `end_date` is the day after the last one. */
  const allDay = (offset: number, days = 1): EventTiming => ({
    isAllDay: true,
    startDate: day(offset),
    endDate: day(offset + days),
    startsAt: null,
    endsAt: null,
    timezone: null,
  });
  /** The Monday of the week that is this many weeks ago, counted from today. */
  const mondayAgo = (weeks: number) => startOfWeek(today, 1) - today - weeks * 7;

  return { day, at, timed, allDay, mondayAgo };
}

/** The columns of a repeating event, through the same check as the app's form. */
function repeating(timing: EventTiming, repeat: Omit<Repeat, "until">) {
  const rule = toRule({ ...repeat, until: "" }, timing);
  if (!rule.ok) throw new Error(rule.error);
  return { ...timing, rrule: rule.rrule, rruleUntilAt: rule.rruleUntilAt };
}

/** Always the same id for the same name, so links to a note or task survive another run. */
function idsOf(username: string) {
  return (name: string) => {
    const hex = createHash("sha256").update(`${username}/${name}`).digest("hex");
    // Version 8 is the kind of UUID whose content is up to us.
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };
}

/** Gives each row the position after the one before it, in the order they are listed. */
function inOrder<T>(rows: T[]): (T & { position: string })[] {
  let position: string | null = null;
  return rows.map((row) => ({ ...row, position: (position = keyBetween(position, null)) }));
}

const text = (bodyMd: string) => ({ bodyMd, wordCount: countWords(bodyMd) });
const page = (title: string, bodyMd: string) => ({ title, ...text(bodyMd), excerpt: excerptOf(bodyMd) });

const option = (textMd: string, isCorrect = false) => ({ textMd, isCorrect });
const choice = (questionMd: string, options: ReturnType<typeof option>[]) => ({ kind: "choice" as const, questionMd, options });
const selfCheck = (questionMd: string, answer: string) => ({ kind: "self_check" as const, questionMd, options: [option(answer, true)] });

function mayasRows(now: Date): StudentRows {
  const id = idsOf("maya");
  const { day, at, timed, allDay, mondayAgo } = clockOf("America/New_York", now);
  const step = (task: string, titles: string[], completed: number) =>
    inOrder(
      titles.map((title, index) => ({
        id: id(`step/${task}/${index}`),
        taskId: id(`task/${task}`),
        title,
        isCompleted: index < completed,
      })),
    );
  const classes = { calendarSourceId: id("calendar/classes") };
  const own = { calendarSourceId: id("calendar/own") };
  const lecture = timed(mondayAgo(4), "10:00", "10:50");
  const lab = timed(mondayAgo(4) + 1, "13:00", "15:00");
  /** The lecture on this Wednesday, as the series names it. */
  const movedLecture = at(mondayAgo(0) + 2, "10:00").toISOString();
  /** Both have a task for next week, and the lecture is then hidden on that day. */
  const nextLecture = at(mondayAgo(-1) + 4, "10:00");
  const nextSwimming = at(mondayAgo(-1) + 3, "07:30");

  return {
    tags: [
      { id: id("tag/biology"), name: "Biology", colorToken: "success" },
      { id: id("tag/calculus"), name: "Calculus", colorToken: "info" },
      { id: id("tag/history"), name: "History", colorToken: "#7c3aed" },
      { id: id("tag/exam"), name: "Exam", colorToken: "danger" },
      { id: id("tag/unused"), name: "Not used yet", colorToken: "neutral" },
    ],

    calendarSources: [
      { id: id("calendar/classes"), name: "Spring classes", kind: "ics_upload", colorToken: "info" },
      { id: id("calendar/own"), name: "My events", kind: "native", colorToken: "success", isDefault: true },
      { id: id("calendar/hidden"), name: "Campus events", kind: "ics_upload", colorToken: "warning", isVisible: false },
    ],
    calendarEvents: [
      {
        ...classes,
        ...repeating(lecture, { kind: "weekly", days: ["MO", "WE", "FR"] }),
        id: id("event/lecture"),
        icsUid: "lecture@school.test",
        title: "Biology lecture",
        description: "Room 204. Bring the lab notebook on Fridays.",
        url: "https://example.com/biology",
      },
      {
        ...classes,
        ...timed(mondayAgo(0) + 2, "14:00", "14:50"),
        id: id("event/lecture-moved"),
        icsUid: "lecture@school.test",
        masterEventId: id("event/lecture"),
        recurrenceId: movedLecture,
        title: "Biology lecture (moved to the afternoon)",
      },
      {
        ...classes,
        ...repeating(lab, { kind: "biweekly", days: ["TU"] }),
        id: id("event/lab"),
        icsUid: "lab@school.test",
        title: "Biology lab",
      },
      {
        ...classes,
        ...timed(4, "23:59", "23:59"),
        id: id("event/problem-set"),
        icsUid: "problem-set@school.test",
        title: "Problem set 5 due",
        url: "https://example.com/calculus/problem-set-5",
      },
      { ...classes, ...allDay(12, 3), id: id("event/break"), icsUid: "break@school.test", title: "Spring break" },
      { ...own, ...timed(0, "18:00", "19:30"), id: id("event/study-group"), title: "Study group in the library" },
      { ...own, ...timed(1, "18:30", "20:00"), id: id("event/dinner"), title: "Dinner with Sam" },
      // Overlaps the one above, so the week view has to share the space.
      { ...own, ...timed(1, "19:00", "21:00"), id: id("event/movie"), title: "Movie night" },
      { ...own, ...allDay(6), id: id("event/birthday"), title: "Mom's birthday" },
      {
        ...own,
        ...repeating(timed(mondayAgo(3) + 3, "07:30", "08:30"), { kind: "weekly", days: ["TH"] }),
        id: id("event/swimming"),
        title: "Swimming",
      },
      {
        calendarSourceId: id("calendar/hidden"),
        ...timed(2, "12:00", "13:00"),
        id: id("event/fair"),
        icsUid: "fair@school.test",
        title: "Club fair (in a hidden calendar)",
      },
    ],

    tasks: inOrder<Omit<Row<"tasks">, "position">>([
      {
        id: id("task/late-reading"),
        title: "Read chapter 7 on photosynthesis",
        priority: "medium",
        dueDate: day(-2),
      },
      {
        id: id("task/late-quiz"),
        title: "Make up the calculus quiz",
        priority: "high",
        dueAt: at(-1, "17:00"),
      },
      {
        id: id("task/lab-report"),
        title: "Write the lab report",
        descriptionMd: "Use the **template** from class:\n\n- Hypothesis\n- Method\n- Results\n\nSee [the guide](https://example.com/lab-guide).",
        status: "in_progress",
        priority: "high",
        // Just before midnight, so it is still due today whenever this runs.
        dueAt: at(0, "23:59"),
      },
      { id: id("task/flashcards"), title: "Make flashcards for the biology exam", dueDate: day(1), priority: "low" },
      {
        id: id("task/problem-set"),
        title: "Problem set 5 due",
        dueAt: at(4, "23:59"),
        sourceEventId: id("event/problem-set"),
      },
      {
        id: id("task/lecture"),
        title: "Biology lecture",
        descriptionMd: "Bring the lab notebook.",
        dueAt: nextLecture,
        sourceEventId: id("event/lecture"),
        sourceOccurrenceKey: nextLecture.toISOString(),
      },
      {
        id: id("task/swimming"),
        title: "Swimming",
        dueAt: nextSwimming,
        sourceEventId: id("event/swimming"),
        sourceOccurrenceKey: nextSwimming.toISOString(),
      },
      {
        id: id("task/essay"),
        title: "Outline the essay about how the printing press changed who could read, write and disagree in Europe",
        status: "in_progress",
        priority: "medium",
        dueDate: day(9),
      },
      { id: id("task/no-date"), title: "Look for a summer internship" },
      {
        id: id("task/done-recently"),
        title: "Return the library books",
        status: "done",
        dueDate: day(-1),
        completedAt: at(-1, "12:00"),
      },
      {
        id: id("task/done-before"),
        title: "Problem set 4",
        status: "done",
        priority: "medium",
        dueDate: day(-6),
        completedAt: at(-7, "20:00"),
      },
      {
        id: id("task/archived"),
        title: "Buy textbooks",
        status: "done",
        completedAt: at(-30, "15:00"),
        archivedAt: at(-20, "15:00"),
      },
    ]),
    taskSubtasks: [
      ...step("lab-report", ["Draw the graph", "Write the method", "Write the results", "Check the sources"], 2),
      ...step("essay", ["Pick three sources", "Write the thesis"], 0),
    ],
    taskTags: [
      ["late-reading", "biology"],
      ["late-quiz", "calculus"],
      ["lab-report", "biology"],
      ["flashcards", "biology"],
      ["flashcards", "exam"],
      ["problem-set", "calculus"],
      ["essay", "history"],
      ["done-before", "calculus"],
    ].map(([task, tag]) => ({ taskId: id(`task/${task}`), tagId: id(`tag/${tag}`) })),
    taskDoBlocks: [
      { id: id("block/report-today"), taskId: id("task/lab-report"), startsAt: at(0, "16:00"), endsAt: at(0, "17:30") },
      { id: id("block/cards"), taskId: id("task/flashcards"), startsAt: at(1, "11:00"), endsAt: at(1, "12:00") },
      { id: id("block/essay-1"), taskId: id("task/essay"), startsAt: at(2, "09:00"), endsAt: at(2, "10:00") },
      { id: id("block/essay-2"), taskId: id("task/essay"), startsAt: at(5, "09:00"), endsAt: at(5, "11:00") },
    ],

    noteFolders: [
      { id: id("folder/biology"), name: "Biology" },
      { id: id("folder/history"), name: "History" },
      { id: id("folder/empty"), name: "Summer reading" },
    ],
    notes: [
      {
        id: id("note/photosynthesis"),
        folderId: id("folder/biology"),
        ...page(
          "Photosynthesis",
          "# The two stages\n\n1. **Light reactions** in the thylakoid\n2. **Calvin cycle** in the stroma\n\n## To remember\n\n- Water is split, and *oxygen* is left over\n- The Calvin cycle needs ATP and NADPH\n\nMore in [the textbook](https://example.com/textbook).",
        ),
        lastEditedAt: at(-1, "16:20"),
      },
      {
        id: id("note/derivatives"),
        pinnedAt: at(-2, "08:00"),
        ...page("Derivative rules", "- Product rule: (fg)' = f'g + fg'\n- Chain rule: f(g(x))' = f'(g(x)) · g'(x)"),
        lastEditedAt: at(-3, "11:00"),
      },
      { id: id("note/untitled"), ...page("", "Ask about the exam date"), lastEditedAt: at(-5, "09:15") },
      {
        id: id("note/long"),
        folderId: id("folder/history"),
        ...page(
          "History lectures",
          Array.from(
            { length: 40 },
            (_, n) => `## Lecture ${n + 1}\n\nWho could print a book, who could buy one, and what happened to the people who copied them by hand.`,
          ).join("\n\n"),
        ),
        lastEditedAt: at(-8, "14:00"),
      },
      // In no list, and removed when Maya opens her notes a day later.
      { id: id("note/deleted"), ...page("Deleted today", "Nobody should see this."), lastEditedAt: at(-2, "10:00"), deletedAt: now },
      { id: id("note/archived"), ...page("Packing list", "- Charger\n- Notebook"), lastEditedAt: at(-40, "10:00"), archivedAt: at(-39, "10:00") },
    ],

    // None is running, so a tester can start one.
    focusSessions: [
      {
        id: id("focus/completed"),
        taskId: id("task/lab-report"),
        mode: "pomodoro",
        status: "completed",
        actualWorkSeconds: 50 * 60,
        actualBreakSeconds: 5 * 60,
        startedAt: at(-1, "15:00"),
        endedAt: at(-1, "15:57"),
        scratchpadMd: "The second graph needs units.",
        stoppingPointNote: "Finished the method section",
        nextActionNote: "Write the results, starting with the second graph",
      },
      {
        id: id("focus/custom"),
        mode: "custom",
        status: "completed",
        plannedWorkMinutes: 45,
        plannedBreakMinutes: 10,
        actualWorkSeconds: 45 * 60,
        startedAt: at(-3, "10:00"),
        endedAt: at(-3, "10:46"),
      },
      {
        id: id("focus/abandoned"),
        mode: "pomodoro",
        status: "abandoned",
        startedAt: at(-6, "20:00"),
        endedAt: at(-5, "09:00"),
      },
    ],

    journalEntries: [
      { entryDate: day(-9), ...text("First day back. The schedule looks *full*, but fine.") },
      { entryDate: day(-6), entryType: "daily_checkin" as const, moodLevel: 4, ...text("Slept well and finished the problem set early.") },
      { entryDate: day(-4), entryType: "pre_exam_dump" as const, moodLevel: 2, ...text("Worried about the chain rule. I know the product rule, though.") },
      {
        entryDate: day(-1),
        entryType: "session_reflection" as const,
        moodLevel: 4,
        taskId: id("task/lab-report"),
        focusSessionId: id("focus/completed"),
        ...text("Two rounds were enough for the method section."),
      },
      // Two on one day.
      { entryDate: day(-1), moodLevel: 5, ...text("Dinner with Sam was a good idea.") },
    ].map((entry, index) => ({ ...entry, id: id(`entry/${index}`), entryNumber: index + 1 })),

    reminders: [
      {
        id: id("reminder/due"),
        title: "Email the professor about the makeup quiz",
        startsAt: at(-1, "09:00"),
        timezone: "America/New_York",
        doneUntil: at(-2, "09:00"),
      },
      {
        id: id("reminder/weekly"),
        title: "Plan the week",
        startsAt: at(mondayAgo(2) + 6, "19:00"),
        timezone: "America/New_York",
        rrule: "FREQ=WEEKLY;BYDAY=SU",
        // Nothing is due until next Sunday.
        doneUntil: now,
      },
      { id: id("reminder/once"), title: "Register for summer classes", startsAt: at(3, "08:00"), timezone: "America/New_York", doneUntil: now },
    ],
    ...mayasFlashcards(id, at),
  };
}

const BIOLOGY_CARDS = [
  ["What does a mitochondrion do?", "It turns sugar and oxygen into **ATP**, the energy a cell uses."],
  ["What does a ribosome do?", "It builds proteins from the instructions in mRNA."],
  ["Osmosis", "Water moving through a membrane, toward the side with more dissolved in it"],
  ["Which base pairs with adenine in DNA?", "Thymine"],
  ["Which base pairs with adenine in RNA?", "Uracil"],
  ["The four phases of mitosis", "1. Prophase\n2. Metaphase\n3. Anaphase\n4. Telophase"],
] as const;

/** A deck to study and make a quiz from, one with too few cards for wrong answers, and three attempts. */
function mayasFlashcards(id: (name: string) => string, at: (offset: number, time: string) => Date) {
  const questions = [
    { id: id("question/1"), flashcardId: id("card/biology/3"), ...choice("Which base pairs with adenine in DNA?", [option("Uracil"), option("Thymine", true), option("Guanine"), option("Cytosine")]) },
    { id: id("question/2"), ...choice("Which of these have their own DNA?", [option("Mitochondria", true), option("Ribosomes"), option("The nucleus", true), option("The cell membrane")]) },
    { id: id("question/3"), flashcardId: id("card/biology/2"), ...selfCheck("Osmosis", BIOLOGY_CARDS[2][1]) },
  ];
  /** What was chosen for each question, and null for one that is still open. */
  const answers = (attempt: string, answeredAt: Date, chosen: (number[] | null)[], right: boolean[]) =>
    questions.map(({ id: questionId, kind, questionMd, options }, position) => ({
      attemptId: id(attempt),
      position,
      questionId,
      kind,
      questionMd,
      options,
      ...(chosen[position] && { chosen: chosen[position], isCorrect: right[position], answeredAt }),
    }));
  return {
    flashcardDecks: [
      { id: id("deck/biology"), name: "Biology 101: the cell", createdAt: at(-9, "16:00") },
      { id: id("deck/spanish"), name: "Spanish verbs", createdAt: at(-3, "16:00") },
      { id: id("deck/empty"), name: "Statistics formulas", createdAt: at(-1, "16:00") },
    ],
    flashcards: [
      ...BIOLOGY_CARDS.map(([frontMd, backMd], n) => ({ id: id(`card/biology/${n}`), deckId: id("deck/biology"), frontMd, backMd, createdAt: at(-9, `16:${10 + n}`) })),
      { id: id("card/spanish/1"), deckId: id("deck/spanish"), frontMd: "to sleep", backMd: "dormir", createdAt: at(-3, "16:05") },
      { id: id("card/spanish/2"), deckId: id("deck/spanish"), frontMd: "to be able to", backMd: "poder", createdAt: at(-3, "16:06") },
    ],
    quizzes: [{ id: id("quiz/biology"), deckId: id("deck/biology"), title: "Biology 101: the cell", createdAt: at(-6, "18:00") }],
    quizQuestions: inOrder(questions.map((question) => ({ ...question, quizId: id("quiz/biology") }))),
    quizAttempts: [
      { id: id("attempt/1"), quizId: id("quiz/biology"), startedAt: at(-5, "18:00"), finishedAt: at(-5, "18:06"), questionCount: 3, correctCount: 1 },
      { id: id("attempt/2"), quizId: id("quiz/biology"), startedAt: at(-2, "19:30"), finishedAt: at(-2, "19:33"), questionCount: 3, correctCount: 3 },
      { id: id("attempt/open"), quizId: id("quiz/biology"), startedAt: at(-1, "20:00"), questionCount: 3 },
    ],
    quizAttemptResponses: [
      ...answers("attempt/1", at(-5, "18:05"), [[0], [0], []], [false, false, true]),
      ...answers("attempt/2", at(-2, "19:32"), [[1], [0, 2], []], [true, true, true]),
      ...answers("attempt/open", at(-1, "20:01"), [[1], null, null], [true]),
    ],
  } satisfies Partial<StudentRows>;
}

/** One or two of everything, with names that stand out when another student sees them. */
function bensRows(now: Date): StudentRows {
  const id = idsOf("ben");
  const { day, at, timed } = clockOf("Europe/Berlin", now);
  return {
    tags: [{ id: id("tag/chemistry"), name: "Ben's chemistry", colorToken: "warning" }],
    calendarSources: [
      { id: id("calendar/own"), name: "My events", kind: "native", colorToken: "success", isDefault: true },
      { id: id("calendar/classes"), name: "Ben's classes", kind: "ics_upload", colorToken: "info" },
    ],
    calendarEvents: [
      { id: id("event/chess"), calendarSourceId: id("calendar/own"), ...timed(0, "18:00", "20:00"), title: "Ben's chess club" },
      {
        id: id("event/seminar"),
        calendarSourceId: id("calendar/classes"),
        ...timed(1, "09:00", "10:30"),
        // The same id as in Maya's file, as when two students upload the file of one school.
        icsUid: "lecture@school.test",
        title: "Ben's seminar",
      },
    ],
    tasks: inOrder<Omit<Row<"tasks">, "position">>([
      { id: id("task/late"), title: "Ben's late worksheet", dueDate: day(-1), priority: "high" },
      { id: id("task/today"), title: "Ben's presentation", dueDate: day(0), status: "in_progress" },
      { id: id("task/done"), title: "Ben's finished reading", status: "done", completedAt: at(-1, "12:00") },
    ]),
    taskSubtasks: inOrder([{ id: id("step/1"), taskId: id("task/today"), title: "Ben's first slide" }]),
    taskTags: [{ taskId: id("task/today"), tagId: id("tag/chemistry") }],
    taskDoBlocks: [{ id: id("block/1"), taskId: id("task/today"), startsAt: at(0, "15:00"), endsAt: at(0, "16:00") }],
    noteFolders: [{ id: id("folder/1"), name: "Ben's folder" }],
    notes: [{ id: id("note/1"), folderId: id("folder/1"), ...page("Ben's note", "Only Ben may read this."), lastEditedAt: at(-1, "10:00") }],
    focusSessions: [
      {
        id: id("focus/1"),
        taskId: id("task/today"),
        mode: "pomodoro",
        status: "completed",
        actualWorkSeconds: 25 * 60,
        startedAt: at(-1, "14:00"),
        endedAt: at(-1, "14:26"),
        nextActionNote: "Ben's next step",
      },
    ],
    journalEntries: [
      { id: id("entry/1"), entryNumber: 1, entryDate: day(-1), moodLevel: 3, ...text("Ben's journal. Nobody else may read this.") },
    ],
    reminders: [
      {
        id: id("reminder/1"),
        title: "Ben's reminder",
        startsAt: at(-1, "09:00"),
        timezone: "Europe/Berlin",
        doneUntil: at(-2, "09:00"),
      },
    ],
    flashcardDecks: [{ id: id("deck/1"), name: "Ben's deck" }],
    flashcards: [{ id: id("card/1"), deckId: id("deck/1"), frontMd: "Ben's question", backMd: "Ben's answer" }],
    quizzes: [{ id: id("quiz/1"), deckId: id("deck/1"), title: "Ben's quiz" }],
    quizQuestions: inOrder([{ id: id("question/1"), quizId: id("quiz/1"), flashcardId: id("card/1"), ...selfCheck("Ben's question", "Ben's answer") }]),
    quizAttempts: [{ id: id("attempt/1"), quizId: id("quiz/1"), startedAt: at(-1, "15:00"), questionCount: 1 }],
    quizAttemptResponses: [{ attemptId: id("attempt/1"), position: 0, questionId: id("question/1"), ...selfCheck("Ben's question", "Ben's answer") }],
  };
}

export const STUDENTS: Student[] = [
  {
    id: "seed-maya",
    username: "maya_test",
    firstName: "Maya",
    lastName: "Rivera",
    about: "something in every part of the app",
    timezone: "America/New_York",
    rows: mayasRows,
  },
  {
    id: "seed-ben",
    username: "ben_test",
    firstName: "Ben",
    lastName: "Okafor",
    about: "a little of everything, to check that students can't see each other's data",
    timezone: "Europe/Berlin",
    rows: bensRows,
  },
  {
    id: "seed-nia",
    username: "nia_test",
    firstName: "Nia",
    lastName: "Lind",
    about: "nothing, like a new student",
    timezone: null,
    rows: () => ({}),
  },
];
