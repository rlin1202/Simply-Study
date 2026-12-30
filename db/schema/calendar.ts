import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { instant, isOneOf } from "./helpers";

export const CALENDAR_SOURCE_KINDS = ["native", "ics_upload", "ics_subscription"] as const;

export const calendarSources = pgTable(
  "calendar_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind", { enum: CALENDAR_SOURCE_KINDS }).notNull(),
    colorToken: text("color_token").notNull(),
    isVisible: boolean("is_visible").notNull().default(true),
    isDefault: boolean("is_default").notNull().default(false),
  },
  (t) => [
    // A constraint, not uniqueIndex(): drizzle-kit creates indexes after foreign keys, and
    // the composite foreign keys below need this key to exist first.
    unique("calendar_sources_user_id_id_unique").on(t.userId, t.id),
    // One calendar for the events made in the app. Two first events at once can't create two.
    uniqueIndex("calendar_sources_one_native_per_user_unique")
      .on(t.userId)
      .where(sql`${t.kind} = 'native'`),
    check("calendar_sources_kind_check", isOneOf(t.kind, CALENDAR_SOURCE_KINDS)),
  ],
);

export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    calendarSourceId: uuid("calendar_source_id").notNull(),
    // NULL for events created in the app.
    icsUid: text("ics_uid"),
    // '' rather than NULL, because a unique index treats NULLs as distinct and would let
    // the same event be imported twice.
    recurrenceId: text("recurrence_id").notNull().default(""),
    masterEventId: uuid("master_event_id"),
    title: text("title").notNull(),
    description: text("description"),
    url: text("url"),
    isAllDay: boolean("is_all_day").notNull(),
    startsAt: instant("starts_at"),
    endsAt: instant("ends_at"),
    startDate: date("start_date"),
    // Exclusive, as in RFC 5545: a one-day event ends on the following day.
    endDate: date("end_date"),
    timezone: text("timezone"),
    rrule: text("rrule"),
    rruleUntilAt: instant("rrule_until_at"),
    // Text, because an EXDATE is a date for all-day events and an instant for timed ones.
    exdates: text("exdates").array().notNull().default([]),
    deletedAt: instant("deleted_at"),
  },
  (t) => [
    unique("calendar_events_user_id_id_unique").on(t.userId, t.id),
    foreignKey({
      name: "calendar_events_calendar_source_fk",
      columns: [t.userId, t.calendarSourceId],
      foreignColumns: [calendarSources.userId, calendarSources.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "calendar_events_master_event_fk",
      columns: [t.userId, t.masterEventId],
      foreignColumns: [t.userId, t.id],
    }).onDelete("cascade"),
    uniqueIndex("calendar_events_ics_identity_unique")
      .on(t.userId, t.calendarSourceId, t.icsUid, t.recurrenceId)
      .where(sql`${t.icsUid} IS NOT NULL`),
    index("calendar_events_calendar_source_idx").on(t.userId, t.calendarSourceId),
    // One changed version per date of a series. It also finds the changed dates of a series.
    uniqueIndex("calendar_events_changed_date_unique")
      .on(t.userId, t.masterEventId, t.recurrenceId)
      .where(sql`${t.masterEventId} IS NOT NULL`),
    // A changed date that doesn't say which one it replaces would show beside the original.
    check(
      "calendar_events_changed_date_check",
      sql`${t.masterEventId} IS NULL OR ${t.recurrenceId} <> ''`,
    ),
    check("calendar_events_url_check", sql`${t.url} IS NULL OR ${t.url} ~* '^https?://'`),
    check(
      "calendar_events_all_day_or_timed_check",
      sql`(${t.isAllDay} AND ${t.startDate} IS NOT NULL AND ${t.endDate} IS NOT NULL AND ${t.startsAt} IS NULL AND ${t.endsAt} IS NULL) OR (NOT ${t.isAllDay} AND ${t.startsAt} IS NOT NULL AND ${t.endsAt} IS NOT NULL AND ${t.startDate} IS NULL AND ${t.endDate} IS NULL)`,
    ),
  ],
);
