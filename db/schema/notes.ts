import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { focusSessions } from "./focus";
import { instant, isOneOf, timestamps } from "./helpers";
import { tasks } from "./tasks";

/** Flat on purpose: a folder can't be in another one, so moving a note changes one row. */
export const noteFolders = pgTable(
  "note_folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ...timestamps(),
  },
  (t) => [
    unique("note_folders_user_id_id_unique").on(t.userId, t.id),
    uniqueIndex("note_folders_user_id_lower_name_unique").on(t.userId, sql`lower(${t.name})`),
  ],
);

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    excerpt: text("excerpt").notNull().default(""),
    // Leave this out of sidebar list queries.
    bodyMd: text("body_md").notNull().default(""),
    // Optimistic concurrency: update WHERE content_version = the version you read, and add 1.
    contentVersion: integer("content_version").notNull().default(1),
    wordCount: integer("word_count").notNull().default(0),
    // None of these three is part of the text, so changing them leaves content_version alone.
    folderId: uuid("folder_id"),
    pinnedAt: instant("pinned_at"),
    archivedAt: instant("archived_at"),
    lastEditedAt: instant("last_edited_at").notNull().defaultNow(),
    // Kept for a day, for Undo. Every query has to leave these rows out.
    deletedAt: instant("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    unique("notes_user_id_id_unique").on(t.userId, t.id),
    // The companion SQL migration replaces this with ON DELETE SET NULL (folder_id).
    foreignKey({
      name: "notes_folder_fk",
      columns: [t.userId, t.folderId],
      foreignColumns: [noteFolders.userId, noteFolders.id],
    }).onDelete("restrict"),
    index("notes_folder_idx")
      .on(t.userId, t.folderId)
      .where(sql`${t.folderId} IS NOT NULL`),
  ],
);

export const JOURNAL_ENTRY_TYPES = [
  "freeform",
  "daily_checkin",
  "pre_exam_dump",
  "session_reflection",
] as const;

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Take the per-user advisory lock in its own statement before reading MAX(entry_number).
    entryNumber: integer("entry_number").notNull(),
    entryDate: date("entry_date").notNull(),
    entryType: text("entry_type", { enum: JOURNAL_ENTRY_TYPES }).notNull().default("freeform"),
    moodLevel: smallint("mood_level"),
    taskId: uuid("task_id"),
    focusSessionId: uuid("focus_session_id"),
    bodyMd: text("body_md").notNull().default(""),
    contentVersion: integer("content_version").notNull().default(1),
    wordCount: integer("word_count").notNull().default(0),
    // As in notes. MAX(entry_number) includes these rows, or Undo could bring back a taken number.
    deletedAt: instant("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    unique("journal_entries_user_id_id_unique").on(t.userId, t.id),
    unique("journal_entries_user_id_entry_number_unique").on(t.userId, t.entryNumber),
    // The companion SQL migration replaces both of these with ON DELETE SET NULL (<column>).
    foreignKey({
      name: "journal_entries_task_fk",
      columns: [t.userId, t.taskId],
      foreignColumns: [tasks.userId, tasks.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "journal_entries_focus_session_fk",
      columns: [t.userId, t.focusSessionId],
      foreignColumns: [focusSessions.userId, focusSessions.id],
    }).onDelete("restrict"),
    index("journal_entries_task_idx")
      .on(t.userId, t.taskId)
      .where(sql`${t.taskId} IS NOT NULL`),
    index("journal_entries_focus_session_idx")
      .on(t.userId, t.focusSessionId)
      .where(sql`${t.focusSessionId} IS NOT NULL`),
    check("journal_entries_entry_type_check", isOneOf(t.entryType, JOURNAL_ENTRY_TYPES)),
    check("journal_entries_mood_level_check", sql`${t.moodLevel} BETWEEN 1 AND 5`),
  ],
);
