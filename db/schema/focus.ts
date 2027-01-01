import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { instant, isOneOf } from "./helpers";
import { tasks } from "./tasks";

export const FOCUS_MODES = ["pomodoro", "flowtime", "custom"] as const;
export const FOCUS_STATUSES = ["running", "paused", "completed", "abandoned"] as const;
export const FOCUS_PHASES = ["work", "break"] as const;

export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    taskId: uuid("task_id"),
    mode: text("mode", { enum: FOCUS_MODES }).notNull(),
    status: text("status", { enum: FOCUS_STATUSES }).notNull(),
    currentPhase: text("current_phase", { enum: FOCUS_PHASES }),
    // On resume, move this forward by `now() - paused_at` so paused time is not counted.
    phaseStartedAt: instant("phase_started_at"),
    pausedAt: instant("paused_at"),
    // Defaults and ranges come from the Focus screen in the design spec. Set both to NULL
    // explicitly for a mode with no planned length, such as flowtime.
    plannedWorkMinutes: integer("planned_work_minutes").default(25),
    plannedBreakMinutes: integer("planned_break_minutes").default(5),
    /** The length of every fourth break. NULL means that all breaks are the same. */
    plannedLongBreakMinutes: integer("planned_long_break_minutes"),
    /** Counts the work phases that were left for a break, also those finished early. */
    completedWorkPhases: integer("completed_work_phases").notNull().default(0),
    // A phase counts as far as it got, up to its planned length. See countedMs in lib/focus/timer.ts.
    actualWorkSeconds: integer("actual_work_seconds").notNull().default(0),
    actualBreakSeconds: integer("actual_break_seconds").notNull().default(0),
    scratchpadMd: text("scratchpad_md").notNull().default(""),
    stoppingPointNote: text("stopping_point_note"),
    nextActionNote: text("next_action_note"),
    startedAt: instant("started_at").notNull().defaultNow(),
    endedAt: instant("ended_at"),
    /**
     * When something last happened on the page of a flowtime session. Without a planned end, nothing
     * else says when a forgotten session was left.
     */
    lastActiveAt: instant("last_active_at"),
  },
  (t) => [
    unique("focus_sessions_user_id_id_unique").on(t.userId, t.id),
    // The companion SQL migration replaces this with ON DELETE SET NULL (task_id).
    foreignKey({
      name: "focus_sessions_task_fk",
      columns: [t.userId, t.taskId],
      foreignColumns: [tasks.userId, tasks.id],
    }).onDelete("restrict"),
    index("focus_sessions_task_idx")
      .on(t.userId, t.taskId)
      .where(sql`${t.taskId} IS NOT NULL`),
    // For the history of a week. The id settles two sessions with the same start.
    index("focus_sessions_started_idx").on(t.userId, t.startedAt, t.id),
    // At most one active session per user. Finished sessions are not in the index.
    uniqueIndex("focus_sessions_one_active_per_user_unique")
      .on(t.userId)
      .where(sql`${t.status} IN ('running', 'paused')`),
    check("focus_sessions_mode_check", isOneOf(t.mode, FOCUS_MODES)),
    check("focus_sessions_status_check", isOneOf(t.status, FOCUS_STATUSES)),
    check("focus_sessions_current_phase_check", isOneOf(t.currentPhase, FOCUS_PHASES)),
    check(
      "focus_sessions_planned_work_minutes_check",
      sql`${t.plannedWorkMinutes} BETWEEN 5 AND 90`,
    ),
    check(
      "focus_sessions_planned_break_minutes_check",
      sql`${t.plannedBreakMinutes} BETWEEN 1 AND 30`,
    ),
    check(
      "focus_sessions_planned_long_break_minutes_check",
      sql`${t.plannedLongBreakMinutes} BETWEEN 5 AND 60`,
    ),
    check("focus_sessions_completed_work_phases_check", sql`${t.completedWorkPhases} >= 0`),
    check(
      "focus_sessions_last_active_at_check",
      sql`(${t.mode} = 'flowtime') = (${t.lastActiveAt} IS NOT NULL)`,
    ),
    check(
      "focus_sessions_flowtime_has_no_plan_check",
      sql`${t.mode} <> 'flowtime' OR num_nonnulls(${t.plannedWorkMinutes}, ${t.plannedBreakMinutes}, ${t.plannedLongBreakMinutes}) = 0`,
    ),
    check(
      "focus_sessions_paused_at_check",
      sql`(${t.status} = 'paused') = (${t.pausedAt} IS NOT NULL)`,
    ),
    check(
      "focus_sessions_active_phase_check",
      sql`${t.status} NOT IN ('running', 'paused') OR (${t.currentPhase} IS NOT NULL AND ${t.phaseStartedAt} IS NOT NULL)`,
    ),
  ],
);
