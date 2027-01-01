import { and, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import type { Transaction } from "@/db/locks";
import { focusSessions, tasks } from "@/db/schema";
import type { FocusLengths } from "@/lib/focus/lengths";
import { getPhaseTiming } from "@/lib/focus/timer";
import {
  ABANDON_AFTER_MS,
  abandonIfStale,
  closeSession,
  isActiveAfter,
  completePhase,
  finishPhase,
  pauseSession,
  resumeSession,
} from "@/lib/focus/transitions";

const sessionColumns = {
  id: focusSessions.id,
  taskId: focusSessions.taskId,
  status: focusSessions.status,
  currentPhase: focusSessions.currentPhase,
  phaseStartedAt: focusSessions.phaseStartedAt,
  pausedAt: focusSessions.pausedAt,
  plannedWorkMinutes: focusSessions.plannedWorkMinutes,
  plannedBreakMinutes: focusSessions.plannedBreakMinutes,
  plannedLongBreakMinutes: focusSessions.plannedLongBreakMinutes,
  completedWorkPhases: focusSessions.completedWorkPhases,
  actualWorkSeconds: focusSessions.actualWorkSeconds,
  actualBreakSeconds: focusSessions.actualBreakSeconds,
  lastActiveAt: focusSessions.lastActiveAt,
  scratchpadMd: focusSessions.scratchpadMd,
};

type FocusSessionRow = typeof focusSessions.$inferSelect;
type FocusSessionChanges = Partial<typeof focusSessions.$inferInsert>;

/** The user's running or paused session, as the Focus screen needs it. */
export type ActiveFocusSession = Pick<FocusSessionRow, keyof typeof sessionColumns>;

export type FocusPlan = { taskId: string | null } & (FocusLengths | { isFlowtime: true });

export type ReadyToResumeNote = Pick<FocusSessionRow, "stoppingPointNote" | "nextActionNote">;

export type FocusTaskOption = Pick<typeof tasks.$inferSelect, "id" | "title">;

const isActive = inArray(focusSessions.status, ["running", "paused"]);

const ownActiveSession = (userId: string, sessionId: string) =>
  and(eq(focusSessions.userId, userId), eq(focusSessions.id, sessionId), isActive);

/**
 * Applies `change` to an active session and returns the session as saved. Returns null if the
 * session is no longer active, for example because another tab ended it.
 *
 * FOR UPDATE makes a second request wait here and then read what the first one saved, so two open
 * tabs cannot count one phase twice. `change` returns null when there is nothing left to do.
 */
async function changeActiveSession(
  userId: string,
  sessionId: string,
  now: Date,
  change: (session: ActiveFocusSession) => FocusSessionChanges | null,
): Promise<ActiveFocusSession | null> {
  return db.transaction(async (tx) => {
    const own = ownActiveSession(userId, sessionId);
    const [session] = await tx.select(sessionColumns).from(focusSessions).where(own).for("update");
    if (!session) return null;

    const abandoned = abandonIfStale(session, now);
    if (abandoned) {
      await tx.update(focusSessions).set(abandoned).where(own);
      return null;
    }

    const changes = change(session);
    if (!changes) return session;
    const [saved] = await tx
      .update(focusSessions)
      .set(changes)
      .where(own)
      .returning(sessionColumns);
    return saved;
  });
}

/**
 * The user's active session, or null. This is also where the 12-hour rule is applied: a session
 * matters only when its owner comes back, so no scheduled job is needed.
 */
export async function getActiveFocusSession(
  userId: string,
  now = new Date(),
): Promise<ActiveFocusSession | null> {
  const [session] = await db
    .select(sessionColumns)
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, userId), isActive));
  if (!session) return null;
  if (!abandonIfStale(session, now)) return session;
  return changeActiveSession(userId, session.id, now, () => null);
}

/**
 * Starts a session, or returns the one that is already active. `started` tells them apart.
 *
 * The partial unique index allows one active session per user. If two tabs start at once, the
 * index lets one insert win and ON CONFLICT DO NOTHING sends the other to the winner's session.
 */
export async function startFocusSession(
  userId: string,
  plan: FocusPlan,
  now = new Date(),
): Promise<{ started: boolean; session: ActiveFocusSession }> {
  const existing = await getActiveFocusSession(userId, now);
  if (existing) return { started: false, session: existing };

  const [created] = await db.transaction(async (tx) =>
    tx
      .insert(focusSessions)
      .values({
        userId,
        // A task deleted since the page loaded should not stop someone from studying.
        taskId: await lockOwnTask(tx, userId, plan.taskId),
        status: "running",
        currentPhase: "work",
        phaseStartedAt: now,
        startedAt: now,
        ...modeColumns(plan, now),
      })
      .onConflictDoNothing({ target: focusSessions.userId, where: isActiveIndexPredicate })
      .returning(sessionColumns),
  );
  if (created) return { started: true, session: created };

  const winner = await getActiveFocusSession(userId, now);
  if (!winner) throw new Error("Another focus session started and ended at the same moment.");
  return { started: false, session: winner };
}

function modeColumns(plan: FocusPlan, now: Date) {
  if ("isFlowtime" in plan) {
    // NULL has to be written out, or the columns would take their defaults.
    const noPlan = { plannedWorkMinutes: null, plannedBreakMinutes: null, plannedLongBreakMinutes: null };
    return { mode: "flowtime", lastActiveAt: now, ...noPlan } as const;
  }
  const { plannedWorkMinutes, plannedBreakMinutes, plannedLongBreakMinutes } = plan;
  const isClassic = plannedWorkMinutes === 25 && plannedBreakMinutes === 5;
  const mode = isClassic ? "pomodoro" : "custom";
  return { mode, plannedWorkMinutes, plannedBreakMinutes, plannedLongBreakMinutes } as const;
}

/** Written without parameters, because Postgres matches it against the index's own text. */
const isActiveIndexPredicate = sql`status IN ('running', 'paused')`;

/** Pausing a session that another tab already paused changes nothing. */
export function pauseFocusSession(userId: string, sessionId: string, now = new Date()) {
  return changeActiveSession(userId, sessionId, now, (session) =>
    session.status === "running" ? pauseSession(session, now) : null,
  );
}

/** Resuming a session that is already running changes nothing. */
export function resumeFocusSession(userId: string, sessionId: string, now = new Date()) {
  return changeActiveSession(userId, sessionId, now, (session) =>
    session.status === "paused" ? resumeSession(session, now) : null,
  );
}

/**
 * Moves on to the next phase if the current one has reached its planned length. Otherwise it
 * changes nothing: another tab was first, or the browser's clock is ahead of the server's.
 */
export function completeFocusPhase(userId: string, sessionId: string, now = new Date()) {
  return changeActiveSession(userId, sessionId, now, (session) =>
    session.status === "running" && getPhaseTiming(session, now).isComplete
      ? completePhase(session, now)
      : null,
  );
}

/**
 * Moves on to the next phase before its time is up, because the student chose to.
 *
 * `phaseStartedAt` says which phase they saw. If another tab has moved on since then, this changes
 * nothing, or the press would finish the phase after it. Both dates went through JavaScript, so
 * they agree although Postgres is more exact.
 */
export function finishFocusPhase(
  userId: string,
  sessionId: string,
  phaseStartedAt: Date,
  now = new Date(),
) {
  return changeActiveSession(userId, sessionId, now, (session) =>
    session.phaseStartedAt?.getTime() === phaseStartedAt.getTime()
      ? finishPhase(session, now)
      : null,
  );
}

type SeenPhase = { isPaused: boolean; phaseStartedAt: Date };

/** Resuming moves the start, so this also notices a pause that is over. */
const isSamePhase = (session: ActiveFocusSession, seen: SeenPhase) =>
  (session.status === "paused") === seen.isPaused && session.phaseStartedAt?.getTime() === seen.phaseStartedAt.getTime();

/**
 * Ends the session and saves what the student wrote. A session past the 12-hour limit is saved as
 * abandoned, but still keeps the notes. If it already ended in another tab, only what was written
 * here is saved. Returns false if the user has no such session. `until` is when the student really
 * stopped, if they were away from a flowtime session. `seen` is the phase that the page showed.
 * Returns "changed", and saves nothing, if they paused, went on or did something after `until` in
 * another tab or on another device, because the page then promised another time than this would save.
 */
export async function endFocusSession(
  userId: string,
  sessionId: string,
  notes: ReadyToResumeNote & Partial<Pick<FocusSessionRow, "scratchpadMd">>,
  now = new Date(),
  until: Date | null = null,
  seen: SeenPhase | null = null,
): Promise<boolean | "changed"> {
  return db.transaction(async (tx) => {
    const own = ownActiveSession(userId, sessionId);
    const [session] = await tx.select(sessionColumns).from(focusSessions).where(own).for("update");
    if (!session) {
      const { stoppingPointNote, nextActionNote, scratchpadMd } = notes;
      const saved = await tx
        .update(focusSessions)
        .set({
          // Drizzle leaves out what is undefined.
          stoppingPointNote: stoppingPointNote ?? undefined,
          nextActionNote: nextActionNote ?? undefined,
          scratchpadMd: scratchpadMd || undefined,
          // Changes nothing, but an update without any column is an error.
          id: sessionId,
        })
        .where(and(eq(focusSessions.userId, userId), eq(focusSessions.id, sessionId)));
      return saved.rowCount === 1;
    }

    const isOutdated =
      (until !== null && isActiveAfter(session, until)) || (seen !== null && !isSamePhase(session, seen));
    if (isOutdated && !abandonIfStale(session, now)) return "changed";
    const ended = closeSession(session, now, until);
    await tx
      .update(focusSessions)
      .set({ ...notes, ...ended })
      .where(own);
    return true;
  });
}

/**
 * Notes that the student is at work in a flowtime session. One O(log n) update. A session past the
 * 12-hour limit stays as it is, or a click the next day would count the whole night. Returns the time
 * it noted, or null if it noted nothing.
 */
export async function recordFocusActivity(
  userId: string,
  sessionId: string,
  now = new Date(),
): Promise<Date | null> {
  const limit = new Date(now.getTime() - ABANDON_AFTER_MS);
  const { rowCount } = await db
    .update(focusSessions)
    .set({ lastActiveAt: now })
    .where(
      and(
        ownActiveSession(userId, sessionId),
        eq(focusSessions.mode, "flowtime"),
        eq(focusSessions.status, "running"),
        gt(focusSessions.lastActiveAt, limit),
      ),
    );
  return rowCount === 1 ? now : null;
}

/** Returns false if the session is no longer active. The last save wins. */
export async function saveFocusScratchpad(
  userId: string,
  sessionId: string,
  scratchpadMd: string,
): Promise<boolean> {
  const result = await db
    .update(focusSessions)
    .set({ scratchpadMd })
    .where(ownActiveSession(userId, sessionId));
  return result.rowCount === 1;
}

/** Links a task, or removes the link when `taskId` is null. Returns false if either is gone. */
export async function linkFocusTask(
  userId: string,
  sessionId: string,
  taskId: string | null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (taskId !== null && !(await lockOwnTask(tx, userId, taskId))) return false;
    const result = await tx
      .update(focusSessions)
      .set({ taskId })
      .where(ownActiveSession(userId, sessionId));
    return result.rowCount === 1;
  });
}

/**
 * Tasks worth studying: not archived and not complete. In-progress tasks come first. The task that
 * is linked now is always listed, or the screen could not show its title once it is complete.
 */
export async function listFocusTaskOptions(
  userId: string,
  linkedTaskId: string | null = null,
): Promise<FocusTaskOption[]> {
  const isOpen = and(isNull(tasks.archivedAt), ne(tasks.status, "done"));
  return db
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(
      and(
        eq(tasks.userId, userId),
        linkedTaskId === null ? isOpen : or(isOpen, eq(tasks.id, linkedTaskId)),
      ),
    )
    .orderBy(
      desc(eq(tasks.status, "in_progress")),
      // The same order as on the board.
      sql`${tasks.position} COLLATE "C"`,
      tasks.id,
    );
}

/** What the student wrote when they last ended a session, or null if they wrote nothing. */
export async function getReadyToResumeNote(userId: string): Promise<ReadyToResumeNote | null> {
  const [latest] = await db
    .select({
      stoppingPointNote: focusSessions.stoppingPointNote,
      nextActionNote: focusSessions.nextActionNote,
    })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.userId, userId),
        or(isNotNull(focusSessions.stoppingPointNote), isNotNull(focusSessions.nextActionNote)),
      ),
    )
    .orderBy(desc(focusSessions.endedAt))
    .limit(1);
  return latest ?? null;
}

/**
 * Returns the id if the user has this task, and otherwise null.
 *
 * The lock stops the task from being deleted until the transaction ends. Without it, a delete
 * between this check and the write would make the foreign key reject the write. KEY SHARE is the
 * weakest lock that does this, so editing or moving the task does not have to wait.
 */
async function lockOwnTask(
  tx: Transaction,
  userId: string,
  taskId: string | null,
): Promise<string | null> {
  if (taskId === null) return null;
  const [task] = await tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId)))
    .for("key share");
  return task?.id ?? null;
}
