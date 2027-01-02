import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql, TransactionRollbackError } from "drizzle-orm";

import { db } from "@/db";
import { lockForUser, type Transaction } from "@/db/locks";
import { taskDoBlocks, tags, tasks, taskSubtasks, taskTags } from "@/db/schema";
import { versionOf } from "@/db/version";
import { LONGEST_PLAN_MS, type PlannedWork } from "@/lib/calendar/planned";
import { keyBetween } from "@/lib/tasks/position";

export type Task = typeof tasks.$inferSelect;
export type TaskStatus = Task["status"];
export type Tag = Omit<typeof tags.$inferSelect, "userId">;
export type ChecklistItem = Pick<typeof taskSubtasks.$inferSelect, "title" | "isCompleted">;

/** `id` is new after every save of the form, which writes the whole checklist again. */
export type SavedStep = ChecklistItem & { id: string };

/** What a board card shows. The description is left out, because it can be long. */
export type BoardTask = Pick<
  Task,
  "id" | "title" | "status" | "priority" | "dueDate" | "dueAt" | "completedAt"
> & {
  tags: Tag[];
  checklistDone: number;
  checklistTotal: number;
  /** The times planned for it in the next two days, one that is going on, and the first one later. */
  planned: Pick<PlannedWork, "startsAt" | "endsAt">[];
};

export type TaskDetails = Pick<
  Task,
  "id" | "title" | "descriptionMd" | "status" | "priority" | "dueDate" | "dueAt"
> & {
  tagIds: string[];
  checklist: SavedStep[];
  /** Changes with everything the form can edit. `updateTask` compares it. */
  version: string;
};

export type TaskInput = Pick<Task, "title" | "descriptionMd" | "priority" | "dueDate" | "dueAt"> & {
  tagIds: string[];
  checklist: ChecklistItem[];
};

// Keys are compared by character code, as in lib/tasks/position. The database's own collation
// may ignore case, which would put cards in a different order.
const position = sql<string>`${tasks.position} COLLATE "C"`;
const checklistPosition = sql`${taskSubtasks.position} COLLATE "C"`;
const tagColumns = { id: tags.id, name: tags.name, colorToken: tags.colorToken };

/**
 * A card shows one planned time. The others are for a page that stays open until that one is over.
 * It loads again on each new day, and a second day leaves time to try again after an outage.
 */
const PLANNED_AHEAD_MS = 48 * 3_600_000;

/**
 * The user's unarchived tasks in board order.
 *
 * Three queries, whatever the number of tasks, instead of two more for each card. Matching tags and
 * planned times to tasks through a Map is O(tasks + tags + planned times).
 */
export async function listBoardTasks(userId: string, now = new Date()): Promise<BoardTask[]> {
  const checklist = db
    .select({
      taskId: taskSubtasks.taskId,
      total: sql<number>`count(*)::int`.as("total"),
      done: sql<number>`(count(*) FILTER (WHERE ${taskSubtasks.isCompleted}))::int`.as("done"),
    })
    .from(taskSubtasks)
    .where(eq(taskSubtasks.userId, userId))
    .groupBy(taskSubtasks.taskId)
    .as("checklist");

  const upcoming = db
    .select({
      taskId: taskDoBlocks.taskId,
      startsAt: taskDoBlocks.startsAt,
      endsAt: taskDoBlocks.endsAt,
      previous: sql`lag(${taskDoBlocks.startsAt}) over (partition by ${taskDoBlocks.taskId} order by ${taskDoBlocks.startsAt}, ${taskDoBlocks.id})`
        .mapWith(taskDoBlocks.startsAt)
        .as("previous"),
    })
    .from(taskDoBlocks)
    .where(
      and(
        eq(taskDoBlocks.userId, userId),
        // Says nothing new, but lets the index on the start skip the past.
        gte(taskDoBlocks.startsAt, new Date(now.getTime() - LONGEST_PLAN_MS)),
        gt(taskDoBlocks.endsAt, now),
      ),
    )
    .as("upcoming");

  const [rows, links, planned] = await Promise.all([
    db
      .select({
        id: tasks.id,
        title: tasks.title,
        status: tasks.status,
        priority: tasks.priority,
        dueDate: tasks.dueDate,
        dueAt: tasks.dueAt,
        completedAt: tasks.completedAt,
        checklistDone: sql<number>`coalesce(${checklist.done}, 0)`,
        checklistTotal: sql<number>`coalesce(${checklist.total}, 0)`,
      })
      .from(tasks)
      .leftJoin(checklist, eq(checklist.taskId, tasks.id))
      .where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt)))
      .orderBy(position, asc(tasks.id)),
    db
      .select({ taskId: taskTags.taskId, ...tagColumns })
      .from(taskTags)
      .innerJoin(tags, and(eq(tags.userId, taskTags.userId), eq(tags.id, taskTags.tagId)))
      .where(eq(taskTags.userId, userId))
      .orderBy(asc(tags.name)),
    db
      .select({ taskId: upcoming.taskId, startsAt: upcoming.startsAt, endsAt: upcoming.endsAt })
      .from(upcoming)
      // All that start soon, and the first one after them.
      .where(or(isNull(upcoming.previous), lt(upcoming.previous, new Date(now.getTime() + PLANNED_AHEAD_MS))))
      .orderBy(asc(upcoming.startsAt)),
  ]);

  const tagsByTask = Map.groupBy(links, ({ taskId }) => taskId);
  const plannedByTask = Map.groupBy(planned, ({ taskId }) => taskId);
  return rows.map((row) => ({
    ...row,
    tags: (tagsByTask.get(row.id) ?? []).map(({ id, name, colorToken }) => ({ id, name, colorToken })),
    planned: (plannedByTask.get(row.id) ?? []).map(({ startsAt, endsAt }) => ({ startsAt, endsAt })),
  }));
}

/** Everything the view and the edit form need, or null if the user has no such task. */
export async function getTaskDetails(
  userId: string,
  taskId: string,
  // Inside a transaction, pass it: a query on another connection would not see its changes.
  connection: typeof db | Transaction = db,
): Promise<TaskDetails | null> {
  const [task] = await connection
    .select({
      id: tasks.id,
      title: tasks.title,
      descriptionMd: tasks.descriptionMd,
      status: tasks.status,
      priority: tasks.priority,
      dueDate: tasks.dueDate,
      dueAt: tasks.dueAt,
    })
    .from(tasks)
    .where(ownTask(userId, taskId));
  if (!task) return null;

  const links = await connection
    .select({ tagId: taskTags.tagId })
    .from(taskTags)
    .where(and(eq(taskTags.userId, userId), eq(taskTags.taskId, taskId)))
    .orderBy(taskTags.tagId);
  const checklist = await connection
    .select({ id: taskSubtasks.id, title: taskSubtasks.title, isCompleted: taskSubtasks.isCompleted })
    .from(taskSubtasks)
    .where(and(eq(taskSubtasks.userId, userId), eq(taskSubtasks.taskId, taskId)))
    .orderBy(checklistPosition, asc(taskSubtasks.id));
  const { status, ...fields } = task;
  const form = { ...fields, tagIds: links.map((link) => link.tagId) };
  // Moving a card doesn't count as a change, because the form can't undo a move. The steps have no
  // ids in it, because a save that changes nothing still replaces them.
  const steps = checklist.map(({ title, isCompleted }) => ({ title, isCompleted }));
  return { ...form, checklist, status, version: versionOf({ ...form, checklist: steps }) };
}

/** Adds a task at the top of To-Do and returns its id. */
export async function createTask(userId: string, input: TaskInput): Promise<string> {
  return db.transaction(async (tx) => {
    await lockForUser(tx, "tasks", userId);
    return insertTask(tx, userId, input);
  });
}

/**
 * Like `createTask`, inside a transaction that already holds the user's "tasks" lock.
 * `sourceEventId` links the task to the calendar event it was made from, and `sourceOccurrenceKey` to
 * one date of it.
 */
export async function insertTask(
  tx: Transaction,
  userId: string,
  { tagIds, checklist, ...fields }: TaskInput & { sourceEventId?: string; sourceOccurrenceKey?: string },
): Promise<string> {
  const first = await nextPosition(tx, userId, "todo", null);
  const [{ id }] = await tx
    .insert(tasks)
    .values({ ...fields, userId, status: "todo", position: keyBetween(null, first) })
    .returning({ id: tasks.id });
  await replaceTags(tx, userId, id, tagIds);
  await replaceChecklist(tx, userId, id, checklist);
  return id;
}

/**
 * Saves the edit form. Without `version`, whatever is saved now is replaced. With it, nothing is
 * saved if the task is no longer as it was when the form loaded it, because the form replaces every
 * field and would undo the other change.
 */
export async function updateTask(
  userId: string,
  taskId: string,
  input: TaskInput,
  version?: string,
): Promise<"saved" | "missing" | "changed"> {
  const { tagIds, checklist, ...fields } = input;
  return db.transaction(async (tx) => {
    // The lock keeps two saves of one task from mixing their tags or checklists, and from both
    // finding the version they expect.
    const [row] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(ownTask(userId, taskId))
      .for("update");
    if (!row) return "missing";
    if (version !== undefined) {
      const current = await getTaskDetails(userId, taskId, tx);
      if (current?.version !== version) return "changed";
    }
    await tx.update(tasks).set(fields).where(ownTask(userId, taskId));
    await replaceTags(tx, userId, taskId, tagIds);
    await replaceChecklist(tx, userId, taskId, checklist);
    return "saved";
  });
}

/** Ticks one step, or unticks it. Returns false if the user has no such step in that task. */
export async function setStepCompleted(
  userId: string,
  taskId: string,
  stepId: string,
  isCompleted: boolean,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // `updateTask` holds the same lock from comparing the version until it has replaced the
    // checklist. Without it, a tick in between would be lost without a word.
    const [row] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(ownTask(userId, taskId))
      .for("update");
    if (!row) return false;
    const result = await tx
      .update(taskSubtasks)
      .set({ isCompleted })
      .where(
        and(
          eq(taskSubtasks.userId, userId),
          eq(taskSubtasks.taskId, taskId),
          eq(taskSubtasks.id, stepId),
        ),
      );
    return result.rowCount === 1;
  });
}

/**
 * Moves a task into `status`, directly below the task `afterId`, or to the top when it is null.
 * Returns false if either task is no longer there, which means the browser's board is out of date.
 *
 * Undo sends `from`, the column that the task was moved to. If it has left that column since, in
 * another tab, Undo would take back a move that the student didn't mean, so it is refused.
 *
 * Only this task's row is written. The lock stops two moves from choosing the same key, and the
 * neighbour search includes archived tasks, so keys stay unique if one of those comes back.
 */
export async function moveTask(
  userId: string,
  taskId: string,
  target: { status: TaskStatus; afterId: string | null; from?: TaskStatus },
): Promise<boolean> {
  const { status, afterId, from } = target;
  if (afterId === taskId) return false;

  return db.transaction(async (tx) => {
    await lockForUser(tx, "tasks", userId);

    const [task] = await tx
      .select({ status: tasks.status, completedAt: tasks.completedAt })
      .from(tasks)
      .where(and(ownTask(userId, taskId), isNull(tasks.archivedAt)));
    if (!task || (from && task.status !== from)) return false;

    let above: string | null = null;
    if (afterId !== null) {
      const [anchor] = await tx
        .select({ position: tasks.position })
        .from(tasks)
        .where(and(ownTask(userId, afterId), eq(tasks.status, status), isNull(tasks.archivedAt)));
      if (!anchor) return false;
      above = anchor.position;
    }
    const below = await nextPosition(tx, userId, status, above, taskId);

    await tx
      .update(tasks)
      .set({
        status,
        position: keyBetween(above, below),
        // Reordering inside Complete keeps the original time.
        completedAt: status === "done" ? (task.completedAt ?? new Date()) : null,
      })
      .where(ownTask(userId, taskId));
    return true;
  });
}

/** At most one is set, as the CHECK on `tasks` requires. */
export type Due = Pick<Task, "dueDate" | "dueAt">;

/**
 * Gives a task on the board a new deadline, but only while `from` is still its deadline. Otherwise
 * it was changed in another tab, and the student would undo that change without having seen it.
 * Returns false then, and also when the user has no such task.
 *
 * Comparing inside the UPDATE needs no lock: of two at once, the second waits for the row and then
 * finds another deadline. O(log n) for the lookup by id.
 */
export async function changeTaskDue(
  userId: string,
  taskId: string,
  { from, to }: DueChange,
): Promise<boolean> {
  return changeDue(db, userId, taskId, { from, to });
}

export type DueChange = { from: Due; to: Due };

/**
 * The same for several tasks at once. All of them change or none does, so that one Undo can take
 * everything back. O(tasks) statements in one transaction, for the few that are late at a time.
 *
 * Always in order of their ids: two requests that lock the same rows in another order would wait
 * for each other forever.
 */
export async function changeTaskDues(
  userId: string,
  changes: (DueChange & { taskId: string })[],
): Promise<boolean> {
  const ordered = changes.toSorted((a, b) => (a.taskId < b.taskId ? -1 : 1));
  try {
    await db.transaction(async (tx) => {
      for (const { taskId, ...change } of ordered) {
        if (!(await changeDue(tx, userId, taskId, change))) tx.rollback();
      }
    });
    return true;
  } catch (reason) {
    if (reason instanceof TransactionRollbackError) return false;
    throw reason;
  }
}

async function changeDue(
  on: typeof db | Transaction,
  userId: string,
  taskId: string,
  { from, to }: DueChange,
): Promise<boolean> {
  const result = await on
    .update(tasks)
    .set({ dueDate: to.dueDate, dueAt: to.dueAt })
    .where(
      and(
        ownTask(userId, taskId),
        isNull(tasks.archivedAt),
        // A finished task shows on no list of open work, so a new date would change nothing.
        ne(tasks.status, "done"),
        sql`${tasks.dueDate} IS NOT DISTINCT FROM ${from.dueDate}::date`,
        // A Date only has milliseconds, and Postgres keeps microseconds.
        sql`date_trunc('milliseconds', ${tasks.dueAt}) IS NOT DISTINCT FROM ${from.dueAt?.toISOString() ?? null}::timestamptz`,
      ),
    );
  return result.rowCount === 1;
}

export type ArchivedTask = Pick<Task, "id" | "title" | "status">;

/** The user's archived tasks, most recently archived first. */
export async function listArchivedTasks(userId: string): Promise<ArchivedTask[]> {
  return db
    .select({ id: tasks.id, title: tasks.title, status: tasks.status })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNotNull(tasks.archivedAt)))
    .orderBy(desc(tasks.archivedAt), asc(tasks.id));
}

/** Hides a task from the board. Returns false if the user has no such task. */
export async function archiveTask(userId: string, taskId: string): Promise<boolean> {
  const result = await db
    .update(tasks)
    .set({ archivedAt: new Date() })
    .where(and(ownTask(userId, taskId), isNull(tasks.archivedAt)));
  return result.rowCount === 1;
}

/** Puts an archived task back where it was. Returns false if there is none. */
export async function unarchiveTask(userId: string, taskId: string): Promise<boolean> {
  const result = await db
    .update(tasks)
    .set({ archivedAt: null })
    .where(and(ownTask(userId, taskId), isNotNull(tasks.archivedAt)));
  return result.rowCount === 1;
}

/** Deletes a task with its checklist and tag links. Returns false if the user has no such task. */
export async function deleteTask(userId: string, taskId: string): Promise<boolean> {
  const result = await db.delete(tasks).where(ownTask(userId, taskId));
  return result.rowCount === 1;
}

const ownTask = (userId: string, taskId: string) =>
  and(eq(tasks.userId, userId), eq(tasks.id, taskId));

/** The first key below `above` in a column, or the first of all when `above` is null. */
async function nextPosition(
  tx: Transaction,
  userId: string,
  status: TaskStatus,
  above: string | null,
  ignoreTaskId?: string,
): Promise<string | null> {
  const [next] = await tx
    .select({ position: tasks.position })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        eq(tasks.status, status),
        above === null ? undefined : gt(position, above),
        ignoreTaskId === undefined ? undefined : ne(tasks.id, ignoreTaskId),
      ),
    )
    .orderBy(position)
    .limit(1);
  return next?.position ?? null;
}

async function replaceTags(tx: Transaction, userId: string, taskId: string, tagIds: string[]) {
  await tx
    .delete(taskTags)
    .where(and(eq(taskTags.userId, userId), eq(taskTags.taskId, taskId)));
  if (tagIds.length === 0) return;

  // Looking the tags up first drops any that were deleted meanwhile or belong to someone else.
  const owned = await tx
    .select({ tagId: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.id, tagIds)));
  if (owned.length === 0) return;
  await tx.insert(taskTags).values(owned.map(({ tagId }) => ({ userId, taskId, tagId })));
}

/** Nothing refers to a checklist row, so replacing all of them is simpler than comparing. */
async function replaceChecklist(
  tx: Transaction,
  userId: string,
  taskId: string,
  items: ChecklistItem[],
) {
  await tx
    .delete(taskSubtasks)
    .where(and(eq(taskSubtasks.userId, userId), eq(taskSubtasks.taskId, taskId)));
  if (items.length === 0) return;

  let last: string | null = null;
  const rows = items.map(({ title, isCompleted }) => {
    last = keyBetween(last, null);
    return { userId, taskId, title, isCompleted, position: last };
  });
  await tx.insert(taskSubtasks).values(rows);
}
