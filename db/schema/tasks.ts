import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { calendarEvents } from "./calendar";
import { instant, isOneOf, timestamps } from "./helpers";

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export const TASK_PRIORITIES = ["none", "low", "medium", "high"] as const;

// Base-62 ordering keys. A trailing '0' is banned because nothing sorts between "a" and
// "a0", which would leave no room to drop a card there. Sort with `COLLATE "C"`, then `id`.
const isValidPosition = (position: AnyPgColumn) =>
  sql`length(${position}) > 0 AND right(${position}, 1) <> '0'`;

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The event it was made from. For one date of a repeating event, the whole series. */
    sourceEventId: uuid("source_event_id"),
    /** Which date of the series, as in `recurrence_id`. Empty for an event that happens once. */
    sourceOccurrenceKey: text("source_occurrence_key").notNull().default(""),
    title: text("title").notNull(),
    descriptionMd: text("description_md").notNull().default(""),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("none"),
    position: text("position").notNull(),
    // A task is due on a day or at an instant, never both.
    dueDate: date("due_date"),
    dueAt: instant("due_at"),
    completedAt: instant("completed_at"),
    archivedAt: instant("archived_at"),
    ...timestamps(),
  },
  (t) => [
    unique("tasks_user_id_id_unique").on(t.userId, t.id),
    // The companion SQL migration replaces this with ON DELETE SET NULL (source_event_id).
    // Drizzle can only express a plain SET NULL, which would also try to null user_id.
    foreignKey({
      name: "tasks_source_event_fk",
      columns: [t.userId, t.sourceEventId],
      foreignColumns: [calendarEvents.userId, calendarEvents.id],
    }).onDelete("restrict"),
    uniqueIndex("tasks_source_event_unique")
      .on(t.userId, t.sourceEventId, t.sourceOccurrenceKey)
      .where(sql`${t.sourceEventId} IS NOT NULL`),
    check("tasks_status_check", isOneOf(t.status, TASK_STATUSES)),
    check("tasks_priority_check", isOneOf(t.priority, TASK_PRIORITIES)),
    check("tasks_position_check", isValidPosition(t.position)),
    check("tasks_single_due_check", sql`num_nonnulls(${t.dueDate}, ${t.dueAt}) <= 1`),
  ],
);

export const taskSubtasks = pgTable(
  "task_subtasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    taskId: uuid("task_id").notNull(),
    title: text("title").notNull(),
    isCompleted: boolean("is_completed").notNull().default(false),
    position: text("position").notNull(),
  },
  (t) => [
    foreignKey({
      name: "task_subtasks_task_fk",
      columns: [t.userId, t.taskId],
      foreignColumns: [tasks.userId, tasks.id],
    }).onDelete("cascade"),
    index("task_subtasks_task_idx").on(t.userId, t.taskId),
    check("task_subtasks_position_check", isValidPosition(t.position)),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    colorToken: text("color_token").notNull(),
  },
  (t) => [
    unique("tags_user_id_id_unique").on(t.userId, t.id),
    // Must be an index, because a UNIQUE constraint cannot contain an expression.
    uniqueIndex("tags_user_id_lower_name_unique").on(t.userId, sql`lower(${t.name})`),
  ],
);

export const taskTags = pgTable(
  "task_tags",
  {
    userId: text("user_id").notNull(),
    taskId: uuid("task_id").notNull(),
    tagId: uuid("tag_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "task_tags_pk", columns: [t.userId, t.taskId, t.tagId] }),
    foreignKey({
      name: "task_tags_task_fk",
      columns: [t.userId, t.taskId],
      foreignColumns: [tasks.userId, tasks.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "task_tags_tag_fk",
      columns: [t.userId, t.tagId],
      foreignColumns: [tags.userId, tags.id],
    }).onDelete("cascade"),
    // The primary key already serves lookups by task. This one serves lookups by tag.
    index("task_tags_tag_idx").on(t.userId, t.tagId),
  ],
);

/**
 * Time set aside to work on a task, apart from its deadline. A task can have several.
 *
 * To find the ones in a range, look at `starts_at` from 24 hours before it. No block is longer, so
 * the index on the start finds them all.
 */
export const taskDoBlocks = pgTable(
  "task_do_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    startsAt: instant("starts_at").notNull(),
    endsAt: instant("ends_at").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("task_do_blocks_user_id_id_unique").on(t.userId, t.id),
    foreignKey({
      name: "task_do_blocks_task_fk",
      columns: [t.userId, t.taskId],
      foreignColumns: [tasks.userId, tasks.id],
    }).onDelete("cascade"),
    index("task_do_blocks_starts_at_idx").on(t.userId, t.startsAt),
    index("task_do_blocks_task_idx").on(t.userId, t.taskId),
    check(
      "task_do_blocks_length_check",
      sql`${t.endsAt} > ${t.startsAt} AND ${t.endsAt} - ${t.startsAt} <= interval '24 hours'`,
    ),
  ],
);
