import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

/**
 * Database invariant tests.
 *
 * These use raw SQL on purpose. The rules live in Postgres, so they must hold for any client,
 * and the column-scoped SET NULL foreign keys are not what the Drizzle schema declares.
 *
 * Every rejection is paired with an accepted control that differs only in the value under test.
 * Without the control, a typo in the fixture could cause the error and the test would still pass.
 */

const PG = {
  foreignKeyViolation: "23503",
  uniqueViolation: "23505",
  checkViolation: "23514",
} as const;

const PARALLEL_WRITERS = 8;

const PUBLIC_TABLES = [
  "account",
  "calendar_events",
  "calendar_sources",
  "flashcard_decks",
  "flashcards",
  "focus_sessions",
  "journal_entries",
  "note_folders",
  "notes",
  "quiz_attempt_responses",
  "quiz_attempts",
  "quiz_questions",
  "quizzes",
  "rate_limit",
  "reminder_emails",
  "reminders",
  "session",
  "tags",
  "task_do_blocks",
  "task_subtasks",
  "task_tags",
  "tasks",
  "user",
  "user_profiles",
  "verification",
];

let pool: Pool;
let userA: string;
let userB: string;
const createdUserIds: string[] = [];

/** These tests delete users, so refuse to run against anything but a local database. */
function localDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    throw new Error(`Refusing to run destructive tests against "${hostname}".`);
  }
  return url;
}

type Values = Record<string, unknown>;

/** Inserts one row and returns it. Table and column names come only from this file. */
async function insert(table: string, values: Values): Promise<Values> {
  const columns = Object.keys(values);
  const { rows } = await pool.query(
    `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")})
     RETURNING *`,
    Object.values(values),
  );
  return rows[0];
}

async function insertId(table: string, values: Values): Promise<string> {
  return (await insert(table, values)).id as string;
}

async function findById(table: string, id: string): Promise<Values | undefined> {
  const { rows } = await pool.query(`SELECT * FROM "${table}" WHERE id = $1`, [id]);
  return rows[0];
}

async function createUser(): Promise<string> {
  const id = `test-${randomUUID()}`;
  createdUserIds.push(id);
  await insert("user", { id, name: "Test User", email: `${id}@example.test` });
  return id;
}

const newTask = (userId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  title: "Task",
  status: "todo",
  position: "a1",
  ...extra,
});

const newSource = (userId: string) => ({
  id: randomUUID(),
  user_id: userId,
  name: "School",
  kind: "native",
  color_token: "chart-1",
});

const newEvent = (userId: string, sourceId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  calendar_source_id: sourceId,
  title: "Lecture",
  is_all_day: true,
  start_date: "2026-01-01",
  end_date: "2026-01-02",
  ...extra,
});

const newDoBlock = (userId: string, taskId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  task_id: taskId,
  starts_at: "2026-01-01T09:00:00Z",
  ends_at: "2026-01-01T10:00:00Z",
  ...extra,
});

const newTag = (userId: string) => ({
  id: randomUUID(),
  user_id: userId,
  name: "Maths",
  color_token: "chart-1",
});

const newFocusSession = (userId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  mode: "pomodoro",
  status: "completed",
  started_at: new Date(),
  ...extra,
});

const newJournalEntry = (userId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  entry_number: 1,
  entry_date: "2026-01-01",
  entry_type: "freeform",
  ...extra,
});

const newCard = (userId: string, deckId: string) => ({
  id: randomUUID(),
  user_id: userId,
  deck_id: deckId,
  front_md: "Front",
  back_md: "Back",
});

const newQuestion = (userId: string, quizId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  quiz_id: quizId,
  kind: "self_check",
  question_md: "Question",
  options: JSON.stringify([{ textMd: "Answer", isCorrect: true }]),
  position: "V",
  ...extra,
});

const newAttempt = (userId: string, quizId: string, extra: Values = {}) => ({
  id: randomUUID(),
  user_id: userId,
  quiz_id: quizId,
  question_count: 2,
  ...extra,
});
/** One that can stand beside an open one. */
const finished = { finished_at: new Date(), correct_count: 1 };

const newResponse = (userId: string, attemptId: string, extra: Values = {}) => ({
  user_id: userId,
  attempt_id: attemptId,
  position: 0,
  kind: "self_check",
  question_md: "Question",
  options: "[]",
  ...extra,
});

interface Workspace {
  deckId: string;
  cardId: string;
  quizId: string;
  questionId: string;
  attemptId: string;
  folderId: string;
  sourceId: string;
  eventId: string;
  taskId: string;
  tagId: string;
  focusSessionId: string;
}

/** One row in each table that another user-owned table can point to. */
async function createWorkspace(userId: string): Promise<Workspace> {
  const sourceId = await insertId("calendar_sources", newSource(userId));
  const eventId = await insertId("calendar_events", newEvent(userId, sourceId));
  const taskId = await insertId("tasks", newTask(userId));
  const tagId = await insertId("tags", newTag(userId));
  const focusSessionId = await insertId("focus_sessions", newFocusSession(userId));
  const folderId = await insertId("note_folders", { user_id: userId, name: "Biology" });
  const deckId = await insertId("flashcard_decks", { user_id: userId, name: "Cells" });
  const cardId = await insertId("flashcards", newCard(userId, deckId));
  const quizId = await insertId("quizzes", { user_id: userId, title: "Cells", deck_id: deckId });
  const questionId = await insertId("quiz_questions", newQuestion(userId, quizId, { flashcard_id: cardId }));
  const attemptId = await insertId("quiz_attempts", newAttempt(userId, quizId, finished));
  const study = { deckId, cardId, quizId, questionId, attemptId };
  return { sourceId, eventId, taskId, tagId, focusSessionId, folderId, ...study };
}

beforeAll(() => {
  pool = new Pool({ connectionString: localDatabaseUrl(), max: PARALLEL_WRITERS + 2 });
});

beforeEach(async () => {
  userA = await createUser();
  userB = await createUser();
});

afterEach(async () => {
  // Every user-owned row cascades from "user", so this is the only cleanup needed.
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1)`, [createdUserIds.splice(0)]);
});

afterAll(async () => {
  await pool.end();
});

describe("cross-tenant foreign keys", () => {
  interface Link {
    table: string;
    column: string;
    constraint: string;
    row: (userId: string, own: Workspace, target: Workspace) => Values;
  }

  // `own` belongs to the inserting user. `target` supplies only the reference under test.
  const links: Link[] = [
    {
      table: "task_subtasks",
      column: "task_id",
      constraint: "task_subtasks_task_fk",
      row: (user_id, _own, target) => ({
        id: randomUUID(),
        user_id,
        task_id: target.taskId,
        title: "Subtask",
        position: "a1",
      }),
    },
    {
      table: "task_tags",
      column: "task_id",
      constraint: "task_tags_task_fk",
      row: (user_id, own, target) => ({ user_id, task_id: target.taskId, tag_id: own.tagId }),
    },
    {
      table: "task_tags",
      column: "tag_id",
      constraint: "task_tags_tag_fk",
      row: (user_id, own, target) => ({ user_id, task_id: own.taskId, tag_id: target.tagId }),
    },
    {
      table: "tasks",
      column: "source_event_id",
      constraint: "tasks_source_event_fk",
      row: (userId, _own, target) => newTask(userId, { source_event_id: target.eventId }),
    },
    {
      table: "calendar_events",
      column: "calendar_source_id",
      constraint: "calendar_events_calendar_source_fk",
      row: (userId, _own, target) => newEvent(userId, target.sourceId),
    },
    {
      table: "calendar_events",
      column: "master_event_id",
      constraint: "calendar_events_master_event_fk",
      row: (userId, own, target) =>
        newEvent(userId, own.sourceId, {
          master_event_id: target.eventId,
          recurrence_id: "2026-01-08",
        }),
    },
    {
      table: "task_do_blocks",
      column: "task_id",
      constraint: "task_do_blocks_task_fk",
      row: (userId, _own, target) => newDoBlock(userId, target.taskId),
    },
    {
      table: "focus_sessions",
      column: "task_id",
      constraint: "focus_sessions_task_fk",
      row: (userId, _own, target) => newFocusSession(userId, { task_id: target.taskId }),
    },
    {
      table: "journal_entries",
      column: "task_id",
      constraint: "journal_entries_task_fk",
      row: (userId, _own, target) => newJournalEntry(userId, { task_id: target.taskId }),
    },
    {
      table: "journal_entries",
      column: "focus_session_id",
      constraint: "journal_entries_focus_session_fk",
      row: (userId, _own, target) =>
        newJournalEntry(userId, { focus_session_id: target.focusSessionId }),
    },
    {
      table: "notes",
      column: "folder_id",
      constraint: "notes_folder_fk",
      row: (user_id, _own, target) => ({ user_id, title: "Note", folder_id: target.folderId }),
    },
    {
      table: "flashcards",
      column: "deck_id",
      constraint: "flashcards_deck_fk",
      row: (userId, _own, target) => newCard(userId, target.deckId),
    },
    {
      table: "quizzes",
      column: "deck_id",
      constraint: "quizzes_deck_fk",
      row: (user_id, _own, target) => ({ user_id, title: "Quiz", deck_id: target.deckId }),
    },
    {
      table: "quiz_questions",
      column: "quiz_id",
      constraint: "quiz_questions_quiz_fk",
      row: (userId, _own, target) => newQuestion(userId, target.quizId),
    },
    {
      table: "quiz_questions",
      column: "flashcard_id",
      constraint: "quiz_questions_flashcard_fk",
      row: (userId, own, target) => newQuestion(userId, own.quizId, { flashcard_id: target.cardId }),
    },
    {
      table: "quiz_attempts",
      column: "quiz_id",
      constraint: "quiz_attempts_quiz_fk",
      row: (userId, _own, target) => newAttempt(userId, target.quizId),
    },
    {
      table: "quiz_attempt_responses",
      column: "attempt_id",
      constraint: "quiz_attempt_responses_attempt_fk",
      row: (userId, _own, target) => newResponse(userId, target.attemptId),
    },
    {
      table: "quiz_attempt_responses",
      column: "question_id",
      constraint: "quiz_attempt_responses_question_fk",
      row: (userId, own, target) =>
        newResponse(userId, own.attemptId, { question_id: target.questionId }),
    },
  ];

  it.each(links)("rejects another user's $table.$column", async ({ table, constraint, row }) => {
    const a = await createWorkspace(userA);
    const b = await createWorkspace(userB);

    await expect(insert(table, row(userA, a, b))).rejects.toMatchObject({
      code: PG.foreignKeyViolation,
      constraint,
    });
    // Control: the same row pointing at the user's own parent is accepted.
    await expect(insert(table, row(userA, a, a))).resolves.toMatchObject({ user_id: userA });
  });
});

describe("deleting a user", () => {
  /** Row count per table for one user, for every public table that has a user_id column. */
  async function countOwnedRows(userId: string): Promise<Record<string, number>> {
    const { rows: tables } = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'user_id'
       ORDER BY table_name`,
    );
    const counts: Record<string, number> = {};
    for (const { table_name } of tables) {
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM "${table_name}" WHERE user_id = $1`,
        [userId],
      );
      counts[table_name] = rows[0].n;
    }
    return counts;
  }

  /** At least one row in every user-owned table, with every nullable pointer set. */
  async function seedEveryOwnedTable(userId: string): Promise<void> {
    const { sourceId, eventId, tagId, folderId, attemptId, questionId } = await createWorkspace(userId);
    const expiresAt = new Date(Date.now() + 60_000);

    await insert("session", {
      id: randomUUID(),
      user_id: userId,
      token: randomUUID(),
      expires_at: expiresAt,
      updated_at: new Date(),
    });
    await insert("account", {
      id: randomUUID(),
      user_id: userId,
      provider_id: "github",
      account_id: randomUUID(),
      updated_at: new Date(),
    });
    await insert("user_profiles", { user_id: userId });
    await insert("calendar_events", newEvent(userId, sourceId, { master_event_id: eventId, recurrence_id: "2026-01-08" }));
    const taskId = await insertId("tasks", newTask(userId, { source_event_id: eventId }));
    await insert("task_subtasks", {
      id: randomUUID(),
      user_id: userId,
      task_id: taskId,
      title: "Subtask",
      position: "a1",
    });
    await insert("task_tags", { user_id: userId, task_id: taskId, tag_id: tagId });
    await insert("task_do_blocks", newDoBlock(userId, taskId));
    await insert("reminder_emails", { user_id: userId, local_date: "2026-01-01" });
    await insert("reminders", {
      user_id: userId,
      title: "Pay rent",
      starts_at: "2026-01-01T09:00:00Z",
      timezone: "UTC",
    });
    const focusSessionId = await insertId(
      "focus_sessions",
      newFocusSession(userId, { task_id: taskId }),
    );
    await insert(
      "journal_entries",
      newJournalEntry(userId, { task_id: taskId, focus_session_id: focusSessionId }),
    );
    await insert("notes", { id: randomUUID(), user_id: userId, title: "Note", folder_id: folderId });
    await insert("quiz_attempt_responses", newResponse(userId, attemptId, { question_id: questionId }));
  }

  it("removes every row the user owns and leaves other users alone", async () => {
    await seedEveryOwnedTable(userA);
    await seedEveryOwnedTable(userB);

    const before = await countOwnedRows(userA);
    const otherUserBefore = await countOwnedRows(userB);
    // Fails when a new user-owned table is added without extending the seed.
    expect(Object.entries(before).filter(([, n]) => n === 0)).toEqual([]);

    await pool.query(`DELETE FROM "user" WHERE id = $1`, [userA]);

    const after = await countOwnedRows(userA);
    expect(Object.entries(after).filter(([, n]) => n > 0)).toEqual([]);
    expect(await countOwnedRows(userB)).toEqual(otherUserBefore);
  });
});

describe("deleting a linked parent nulls only the pointer", () => {
  it("tasks.source_event_id", async () => {
    const { eventId } = await createWorkspace(userA);
    const task = await insert("tasks", newTask(userA, { source_event_id: eventId }));

    await pool.query(`DELETE FROM calendar_events WHERE id = $1`, [eventId]);

    // Comparing the whole row proves that nothing else changed, user_id included.
    expect(await findById("tasks", task.id as string)).toEqual({ ...task, source_event_id: null });
  });

  it("focus_sessions.task_id", async () => {
    const { taskId } = await createWorkspace(userA);
    const session = await insert("focus_sessions", newFocusSession(userA, { task_id: taskId }));

    await pool.query(`DELETE FROM tasks WHERE id = $1`, [taskId]);

    expect(await findById("focus_sessions", session.id as string)).toEqual({
      ...session,
      task_id: null,
    });
  });

  it("notes.folder_id", async () => {
    const { folderId } = await createWorkspace(userA);
    const note = await insert("notes", { user_id: userA, title: "Note", folder_id: folderId });

    await pool.query(`DELETE FROM note_folders WHERE id = $1`, [folderId]);

    expect(await findById("notes", note.id as string)).toEqual({ ...note, folder_id: null });
  });

  it("quizzes.deck_id and quiz_questions.flashcard_id", async () => {
    const { deckId, quizId, questionId } = await createWorkspace(userA);
    const quiz = await findById("quizzes", quizId);
    const question = await findById("quiz_questions", questionId);

    // Takes its cards along.
    await pool.query(`DELETE FROM flashcard_decks WHERE id = $1`, [deckId]);

    expect(await findById("quizzes", quizId)).toEqual({ ...quiz, deck_id: null });
    expect(await findById("quiz_questions", questionId)).toEqual({ ...question, flashcard_id: null });
  });

  it("quiz_attempt_responses.question_id", async () => {
    const { attemptId, questionId } = await createWorkspace(userA);
    const response = await insert("quiz_attempt_responses", newResponse(userA, attemptId, { question_id: questionId }));

    await pool.query(`DELETE FROM quiz_questions WHERE id = $1`, [questionId]);

    const { rows } = await pool.query(`SELECT * FROM quiz_attempt_responses WHERE attempt_id = $1`, [attemptId]);
    expect(rows).toEqual([{ ...response, question_id: null }]);
  });

  it.each([
    { column: "task_id", parent: "tasks", key: "taskId" },
    { column: "focus_session_id", parent: "focus_sessions", key: "focusSessionId" },
  ] as const)("journal_entries.$column", async ({ column, parent, key }) => {
    const workspace = await createWorkspace(userA);
    const entry = await insert(
      "journal_entries",
      newJournalEntry(userA, {
        task_id: workspace.taskId,
        focus_session_id: workspace.focusSessionId,
      }),
    );

    await pool.query(`DELETE FROM "${parent}" WHERE id = $1`, [workspace[key]]);

    // The entry has two pointers. Only the one whose parent was deleted may be cleared.
    expect(await findById("journal_entries", entry.id as string)).toEqual({
      ...entry,
      [column]: null,
    });
  });
});

describe("quiz attempts", () => {
  it("allows one open attempt per quiz", async () => {
    const { quizId } = await createWorkspace(userA);
    const other = await insertId("quizzes", { user_id: userA, title: "Another" });
    const { id } = await insert("quiz_attempts", newAttempt(userA, quizId));
    await expect(insert("quiz_attempts", newAttempt(userA, quizId))).rejects.toMatchObject({
      code: PG.uniqueViolation,
      constraint: "quiz_attempts_one_open_per_quiz_unique",
    });
    // Controls: another quiz has its own, and finishing the first one makes room.
    await insert("quiz_attempts", newAttempt(userA, other));
    await pool.query(`UPDATE quiz_attempts SET finished_at = now(), correct_count = 2 WHERE id = $1`, [id]);
    await insert("quiz_attempts", newAttempt(userA, quizId));
  });

  it.each([
    { name: "finished without a score", constraint: "quiz_attempts_finished_check", row: { finished_at: new Date() } },
    { name: "a score while it is open", constraint: "quiz_attempts_finished_check", row: { correct_count: 1 } },
    { name: "more right than asked", constraint: "quiz_attempts_score_check", row: { ...finished, correct_count: 3 } },
  ])("rejects $name", async ({ constraint, row }) => {
    const { quizId } = await createWorkspace(userA);
    await expect(insert("quiz_attempts", newAttempt(userA, quizId, row))).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint,
    });
  });

  const answer = { chosen: [1], is_correct: false, answered_at: new Date() };
  it.each(Object.keys(answer))("rejects an answer without its %s", async (column) => {
    const { attemptId } = await createWorkspace(userA);
    await expect(
      insert("quiz_attempt_responses", newResponse(userA, attemptId, { ...answer, [column]: null })),
    ).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint: "quiz_attempt_responses_answered_check",
    });
    await insert("quiz_attempt_responses", newResponse(userA, attemptId, answer));
  });

  it("rejects options that are not a list", async () => {
    const { quizId, attemptId } = await createWorkspace(userA);
    const options = JSON.stringify({ textMd: "Answer" });
    await expect(insert("quiz_questions", newQuestion(userA, quizId, { options }))).rejects.toMatchObject({
      constraint: "quiz_questions_options_check",
    });
    await expect(
      insert("quiz_attempt_responses", newResponse(userA, attemptId, { options })),
    ).rejects.toMatchObject({ constraint: "quiz_attempt_responses_options_check" });
  });
});

describe("focus session state", () => {
  const now = new Date();
  const running = {
    status: "running",
    current_phase: "work",
    phase_started_at: now,
    paused_at: null,
  };
  const paused = { ...running, status: "paused", paused_at: now };

  it.each([
    { name: "running", state: running },
    { name: "paused", state: paused },
    { name: "completed without a phase", state: { status: "completed" } },
    { name: "abandoned without a phase", state: { status: "abandoned" } },
  ])("accepts $name", async ({ state }) => {
    await expect(insert("focus_sessions", newFocusSession(userA, state))).resolves.toMatchObject({
      status: state.status,
    });
  });

  const pausedAtCheck = "focus_sessions_paused_at_check";
  const activePhaseCheck = "focus_sessions_active_phase_check";

  it.each([
    {
      name: "paused without paused_at",
      constraint: pausedAtCheck,
      state: { ...paused, paused_at: null },
    },
    {
      name: "running with paused_at",
      constraint: pausedAtCheck,
      state: { ...running, paused_at: now },
    },
    {
      name: "completed with paused_at",
      constraint: pausedAtCheck,
      state: { status: "completed", paused_at: now },
    },
    {
      name: "running without current_phase",
      constraint: activePhaseCheck,
      state: { ...running, current_phase: null },
    },
    {
      name: "running without phase_started_at",
      constraint: activePhaseCheck,
      state: { ...running, phase_started_at: null },
    },
    {
      name: "paused without current_phase",
      constraint: activePhaseCheck,
      state: { ...paused, current_phase: null },
    },
    {
      name: "paused without phase_started_at",
      constraint: activePhaseCheck,
      state: { ...paused, phase_started_at: null },
    },
  ])("rejects $name", async ({ constraint, state }) => {
    await expect(insert("focus_sessions", newFocusSession(userA, state))).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint,
    });
  });

  it.each([
    { first: "running", second: "running" },
    { first: "running", second: "paused" },
    { first: "paused", second: "running" },
    { first: "paused", second: "paused" },
  ])("blocks a $second session while one is $first", async ({ first, second }) => {
    const states: Record<string, Values> = { running, paused };
    const { id } = await insert("focus_sessions", newFocusSession(userA, states[first]));

    await expect(
      insert("focus_sessions", newFocusSession(userA, states[second])),
    ).rejects.toMatchObject({
      code: PG.uniqueViolation,
      constraint: "focus_sessions_one_active_per_user_unique",
    });

    // Controls: the limit is per user, and finishing the first session lifts it.
    await insert("focus_sessions", newFocusSession(userB, states[second]));
    await pool.query(
      `UPDATE focus_sessions SET status = 'completed', paused_at = NULL WHERE id = $1`,
      [id],
    );
    await insert("focus_sessions", newFocusSession(userA, states[second]));
  });
});

describe("planned focus intervals", () => {
  const work = "planned_work_minutes";
  const rest = "planned_break_minutes";

  it("defaults to 25 minutes of work and 5 of break", async () => {
    await expect(insert("focus_sessions", newFocusSession(userA))).resolves.toMatchObject({
      [work]: 25,
      [rest]: 5,
    });
  });

  it.each([
    { name: "the shortest plan", plan: { [work]: 5, [rest]: 1 } },
    { name: "the longest plan", plan: { [work]: 90, [rest]: 30 } },
    { name: "no plan", plan: { [work]: null, [rest]: null } },
  ])("accepts $name", async ({ plan }) => {
    await expect(insert("focus_sessions", newFocusSession(userA, plan))).resolves.toMatchObject(
      plan,
    );
  });

  it.each([
    { column: work, minutes: 4 },
    { column: work, minutes: 91 },
    { column: rest, minutes: 0 },
    { column: rest, minutes: 31 },
  ])("rejects $column = $minutes", async ({ column, minutes }) => {
    await expect(
      insert("focus_sessions", newFocusSession(userA, { [column]: minutes })),
    ).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint: `focus_sessions_${column}_check`,
    });
  });
});

describe("changed dates of a repeating event", () => {
  const changedDate = (userId: string, { sourceId, eventId }: Workspace, extra: Values = {}) =>
    newEvent(userId, sourceId, {
      master_event_id: eventId,
      recurrence_id: "2026-01-08",
      ...extra,
    });

  it("allows one version per date", async () => {
    const workspace = await createWorkspace(userA);
    await insert("calendar_events", changedDate(userA, workspace));

    await expect(
      insert("calendar_events", changedDate(userA, workspace, { title: "Second version" })),
    ).rejects.toMatchObject({
      code: PG.uniqueViolation,
      constraint: "calendar_events_changed_date_unique",
    });
    // Control: another date of the same series.
    await insert("calendar_events", changedDate(userA, workspace, { recurrence_id: "2026-01-15" }));
  });

  it("must say which date they replace", async () => {
    const workspace = await createWorkspace(userA);
    await expect(
      insert("calendar_events", changedDate(userA, workspace, { recurrence_id: "" })),
    ).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint: "calendar_events_changed_date_check",
    });
    await insert("calendar_events", changedDate(userA, workspace));
  });
});

describe("planned work", () => {
  const start = "2026-01-01T09:00:00Z";

  it.each([
    { name: "one minute", ends_at: "2026-01-01T09:01:00Z" },
    { name: "24 hours", ends_at: "2026-01-02T09:00:00Z" },
  ])("accepts a block of $name", async ({ ends_at }) => {
    const { taskId } = await createWorkspace(userA);
    await insert("task_do_blocks", newDoBlock(userA, taskId, { starts_at: start, ends_at }));
  });

  it.each([
    { name: "no length", ends_at: start },
    { name: "its end before its start", ends_at: "2026-01-01T08:59:00Z" },
    { name: "more than 24 hours", ends_at: "2026-01-02T09:00:01Z" },
  ])("rejects a block with $name", async ({ ends_at }) => {
    const { taskId } = await createWorkspace(userA);
    await expect(
      insert("task_do_blocks", newDoBlock(userA, taskId, { starts_at: start, ends_at })),
    ).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint: "task_do_blocks_length_check",
    });
  });

  it("allows several blocks per task, and deletes them with it", async () => {
    const { taskId } = await createWorkspace(userA);
    const ids = [
      await insertId("task_do_blocks", newDoBlock(userA, taskId)),
      await insertId("task_do_blocks", newDoBlock(userA, taskId)),
    ];
    await pool.query(`DELETE FROM tasks WHERE id = $1`, [taskId]);
    expect(await Promise.all(ids.map((id) => findById("task_do_blocks", id)))).toEqual([
      undefined,
      undefined,
    ]);
  });
});

describe("morning email", () => {
  it("is off until the student turns it on, and every link is different", async () => {
    const a = await insert("user_profiles", { user_id: userA });
    const b = await insert("user_profiles", { user_id: userB });
    expect([a.morning_email, b.morning_email]).toEqual([false, false]);
    expect(a.unsubscribe_token).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.unsubscribe_token).not.toBe(b.unsubscribe_token);
  });

  it("can be recorded once per student and day", async () => {
    const row = { user_id: userA, local_date: "2026-01-01" };
    await insert("reminder_emails", row);
    await expect(insert("reminder_emails", row)).rejects.toMatchObject({
      code: PG.uniqueViolation,
      constraint: "reminder_emails_pk",
    });
    await insert("reminder_emails", { ...row, local_date: "2026-01-02" });
    await insert("reminder_emails", { ...row, slot: "09:15" });
    await insert("reminder_emails", { ...row, user_id: userB });
  });
});

describe("concurrent journal numbering", () => {
  async function appendEntry(client: PoolClient, userId: string): Promise<number> {
    // The lock is its own statement. Under READ COMMITTED each statement gets a new snapshot when
    // it starts, so the MAX below sees whatever the previous lock holder committed. In a single
    // statement, the snapshot would be taken before the wait and MAX would be stale.
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('journal:' || $1, 0))`, [
      userId,
    ]);
    const { rows } = await client.query<{ next: number }>(
      `SELECT COALESCE(MAX(entry_number), 0) + 1 AS next FROM journal_entries WHERE user_id = $1`,
      [userId],
    );
    await client.query(
      `INSERT INTO journal_entries (id, user_id, entry_number, entry_date, entry_type)
       VALUES ($1, $2, $3, '2026-01-01', 'freeform')`,
      [randomUUID(), userId, rows[0].next],
    );
    return rows[0].next;
  }

  it(`gives ${PARALLEL_WRITERS} parallel transactions the numbers 1..${PARALLEL_WRITERS}`, async () => {
    const clients = await Promise.all(
      Array.from({ length: PARALLEL_WRITERS }, () => pool.connect()),
    );
    try {
      // Open every transaction before any of them asks for the lock, so that they really overlap.
      await Promise.all(clients.map((client) => client.query("BEGIN")));
      const results = await Promise.allSettled(
        clients.map(async (client) => {
          try {
            const entryNumber = await appendEntry(client, userA);
            await client.query("COMMIT");
            return entryNumber;
          } catch (error) {
            // Release the lock, or the remaining writers would wait forever.
            await client.query("ROLLBACK");
            throw error;
          }
        }),
      );

      expect(results.filter((r) => r.status === "rejected")).toEqual([]);
    } finally {
      clients.forEach((client) => client.release());
    }

    const { rows } = await pool.query<{ entry_number: number }>(
      `SELECT entry_number FROM journal_entries WHERE user_id = $1 ORDER BY entry_number`,
      [userA],
    );
    expect(rows.map((r) => r.entry_number)).toEqual(
      Array.from({ length: PARALLEL_WRITERS }, (_, i) => i + 1),
    );
  });
});

describe("row level security lockdown", () => {
  it("is enabled on every public table", async () => {
    const { rows } = await pool.query<{ tablename: string; rowsecurity: boolean }>(
      `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'`,
    );
    const actual = Object.fromEntries(rows.map((r) => [r.tablename, r.rowsecurity]));
    expect(actual).toEqual(Object.fromEntries(PUBLIC_TABLES.map((table) => [table, true])));
  });

  it("has no policies, so non-owner roles can read nothing", async () => {
    const { rows } = await pool.query(`SELECT schemaname, tablename, policyname FROM pg_policies`);
    expect(rows).toEqual([]);
  });
});

describe("reminders", () => {
  const next_email_at = "2026-01-01T09:00:00Z";
  const row = (by_email: boolean) => ({
    user_id: userA,
    title: "Pay rent",
    starts_at: next_email_at,
    timezone: "UTC",
    by_email,
    next_email_at,
  });
  it("only has an email to send if the student asked for one", async () => {
    await insert("reminders", row(true));
    await expect(insert("reminders", row(false))).rejects.toMatchObject({
      code: PG.checkViolation,
      constraint: "reminders_email_check",
    });
  });
});
