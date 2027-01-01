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
  "focus_sessions",
  "journal_entries",
  "note_folders",
  "notes",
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

interface Workspace {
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
  return { sourceId, eventId, taskId, tagId, focusSessionId, folderId };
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
    const { sourceId, eventId, tagId, folderId } = await createWorkspace(userId);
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
  it("is enabled on exactly the 17 public tables", async () => {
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
