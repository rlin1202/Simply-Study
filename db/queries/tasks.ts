import { and, asc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { tasks, type TASK_STATUSES } from "@/db/schema";

type TaskStatus = (typeof TASK_STATUSES)[number];

/** Returns the user's open and finished cards, leaving out archived ones. */
export async function listTasks(userId: string) {
  return db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt)))
    .orderBy(asc(tasks.position), asc(tasks.id));
}

export async function createTask(userId: string, title: string, position: string) {
  const [task] = await db.insert(tasks).values({ userId, title, position }).returning();
  return task;
}

/** Moves a card to another column and keeps completed_at in step with its status. */
export async function setTaskStatus(taskId: string, status: TaskStatus) {
  const [task] = await db
    .update(tasks)
    .set({ status, completedAt: status === "done" ? new Date() : null })
    .where(eq(tasks.id, taskId))
    .returning();
  return task;
}
