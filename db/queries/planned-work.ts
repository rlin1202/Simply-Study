import { and, asc, eq, gt, gte, isNull, lt } from "drizzle-orm";

import { db } from "@/db";
import { taskDoBlocks, tasks } from "@/db/schema";
import type { RefusedTiming } from "@/lib/calendar/event-time";
import type { DayRange } from "@/lib/calendar/month";
import { toPlannedTiming, type Plan, type PlannedWork } from "@/lib/calendar/planned";

import { instantsOf } from "./calendar";
import type { Task } from "./tasks";

const columns = {
  id: taskDoBlocks.id,
  startsAt: taskDoBlocks.startsAt,
  endsAt: taskDoBlocks.endsAt,
};

export type CalendarPlannedWork = PlannedWork & Pick<Task, "title" | "status"> & { taskId: string };

/** No planned time is longer. The database checks it. */
const LONGEST = 24 * 3_600_000;

/**
 * The time planned on these days, without that of archived tasks. O(log n + those in the range):
 * nothing lasts longer than a day, so the index on the start finds all of them.
 */
export async function listPlannedWork(
  userId: string,
  range: DayRange,
  timeZone: string,
): Promise<CalendarPlannedWork[]> {
  const { start, end } = instantsOf(range, timeZone);
  return db
    .select({ ...columns, taskId: tasks.id, title: tasks.title, status: tasks.status })
    .from(taskDoBlocks)
    .innerJoin(tasks, and(eq(tasks.userId, taskDoBlocks.userId), eq(tasks.id, taskDoBlocks.taskId)))
    .where(
      and(
        eq(taskDoBlocks.userId, userId),
        gte(taskDoBlocks.startsAt, new Date(start.getTime() - LONGEST)),
        lt(taskDoBlocks.startsAt, end),
        gt(taskDoBlocks.endsAt, start),
        isNull(tasks.archivedAt),
      ),
    );
}

/** All the time planned for one task, the first one first. */
export async function listPlannedFor(userId: string, taskId: string): Promise<PlannedWork[]> {
  return db
    .select(columns)
    .from(taskDoBlocks)
    .where(and(eq(taskDoBlocks.userId, userId), eq(taskDoBlocks.taskId, taskId)))
    .orderBy(asc(taskDoBlocks.startsAt), asc(taskDoBlocks.id));
}

/** Without a task to plan for, or with a time that can't be used, nothing is saved. */
export type SavedPlan = "saved" | "missing" | RefusedTiming;

export async function planWork(userId: string, taskId: string, plan: Plan): Promise<SavedPlan> {
  const timing = toPlannedTiming(plan);
  if (!timing.ok) return timing;
  return db.transaction(async (tx) => {
    // The row lock keeps the task from being deleted until this is in.
    const [task] = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId), isNull(tasks.archivedAt)))
      .for("share");
    if (!task) return "missing";
    const { startsAt, endsAt } = timing;
    await tx.insert(taskDoBlocks).values({ userId, taskId, startsAt, endsAt });
    return "saved";
  });
}

/** With two tabs, the last one wins. All that can be lost is a day, a time and a length. */
export async function changePlannedWork(
  userId: string,
  plannedId: string,
  plan: Plan,
): Promise<SavedPlan> {
  return db.transaction(async (tx) => {
    const isIt = ownPlanned(userId, plannedId);
    const [saved] = await tx
      .select({ startsAt: taskDoBlocks.startsAt })
      .from(taskDoBlocks)
      .where(isIt)
      .for("update");
    if (!saved) return "missing";
    const timing = toPlannedTiming(plan, saved.startsAt);
    if (!timing.ok) return timing;
    const { startsAt, endsAt } = timing;
    await tx.update(taskDoBlocks).set({ startsAt, endsAt }).where(isIt);
    return "saved";
  });
}

/** Returns false if the user has no such planned time. */
export async function deletePlannedWork(userId: string, plannedId: string): Promise<boolean> {
  const { rowCount } = await db.delete(taskDoBlocks).where(ownPlanned(userId, plannedId));
  return rowCount === 1;
}

const ownPlanned = (userId: string, plannedId: string) =>
  and(eq(taskDoBlocks.userId, userId), eq(taskDoBlocks.id, plannedId));
