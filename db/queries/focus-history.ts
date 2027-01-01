import { and, desc, eq, gte, lt, max, notInArray, sql, sum } from "drizzle-orm";

import { db } from "@/db";
import { focusSessions, journalEntries, tasks } from "@/db/schema";
import type { DayRange } from "@/lib/calendar/month";
import { MAX_WEEK_SESSIONS } from "@/lib/focus/limits";

import { instantsOf } from "./calendar";
import { entriesOf } from "./journal";

/** A session that is over, as the history shows it. */
export type HistorySession = {
  id: string;
  taskId: string | null;
  taskTitle: string | null;
  isFlowtime: boolean;
  startedAt: Date;
  endedAt: Date;
  workSeconds: number;
  stoppingPointNote: string | null;
  nextActionNote: string | null;
  /** The newest journal entry about it. */
  entryId: string | null;
};

const own = (userId: string) => eq(focusSessions.userId, userId);
const hasEnded = notInArray(focusSessions.status, ["running", "paused"]);

/**
 * The sessions that started in these days, the newest first, and whether there are older ones.
 * Without a task, a session may have had one that was deleted.
 *
 * O(log n + w) for w sessions in the range, both read from the index on (user_id, started_at, id). The
 * entry of each comes from the index on the session, in O(log n).
 */
export async function listFocusHistory(
  userId: string,
  range: DayRange,
  timeZone: string,
): Promise<{ sessions: HistorySession[]; hasEarlier: boolean; isCut: boolean }> {
  const { start, end } = instantsOf(range, timeZone);
  const entry = db
    .select({ id: journalEntries.id })
    .from(journalEntries)
    .where(and(entriesOf(userId), eq(journalEntries.focusSessionId, focusSessions.id)))
    .orderBy(desc(journalEntries.entryNumber))
    .limit(1)
    .as("entry");
  const [rows, earlier] = await Promise.all([
    db
      .select({
        id: focusSessions.id,
        taskId: focusSessions.taskId,
        taskTitle: tasks.title,
        mode: focusSessions.mode,
        startedAt: focusSessions.startedAt,
        endedAt: focusSessions.endedAt,
        workSeconds: focusSessions.actualWorkSeconds,
        stoppingPointNote: focusSessions.stoppingPointNote,
        nextActionNote: focusSessions.nextActionNote,
        entryId: entry.id,
      })
      .from(focusSessions)
      .leftJoin(tasks, and(eq(tasks.userId, userId), eq(tasks.id, focusSessions.taskId)))
      .leftJoinLateral(entry, sql`true`)
      .where(
        and(own(userId), hasEnded, gte(focusSessions.startedAt, start), lt(focusSessions.startedAt, end)),
      )
      .orderBy(desc(focusSessions.startedAt), desc(focusSessions.id))
      .limit(MAX_WEEK_SESSIONS + 1),
    db
      .select({ id: focusSessions.id })
      .from(focusSessions)
      .where(and(own(userId), hasEnded, lt(focusSessions.startedAt, start)))
      .limit(1),
  ]);
  return {
    sessions: rows
      .slice(0, MAX_WEEK_SESSIONS)
      .map(({ mode, endedAt, ...row }) => ({
        ...row,
        isFlowtime: mode === "flowtime",
        endedAt: endedAt ?? row.startedAt,
      })),
    hasEarlier: earlier.length > 0,
    isCut: rows.length > MAX_WEEK_SESSIONS,
  };
}

/**
 * Deletes a session that is over, with its notes and its time. A running one has to be ended first.
 * A journal entry about it stays.
 */
export async function deleteFocusSession(userId: string, sessionId: string): Promise<void> {
  await db.delete(focusSessions).where(and(own(userId), eq(focusSessions.id, sessionId), hasEnded));
}

export type StudyTime = { seconds: number; sessions: number; lastStartedAt: Date };

/** The time studied for a task, or null before its first session ends. O(sessions of this task), by index. */
export async function getStudyTime(userId: string, taskId: string): Promise<StudyTime | null> {
  const [total] = await db
    .select({
      seconds: sum(focusSessions.actualWorkSeconds).mapWith(Number),
      sessions: sql`count(*)`.mapWith(Number),
      lastStartedAt: max(focusSessions.startedAt),
    })
    .from(focusSessions)
    .where(and(own(userId), eq(focusSessions.taskId, taskId), hasEnded));
  const { seconds, sessions, lastStartedAt } = total;
  return lastStartedAt && { seconds, sessions, lastStartedAt };
}
