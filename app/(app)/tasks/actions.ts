"use server";

import { refresh } from "next/cache";
import type { z } from "zod";

import { getStudyTime, type StudyTime } from "@/db/queries/focus-history";
import { listPlannedFor } from "@/db/queries/planned-work";
import { isFull } from "@/db/queries/storage";
import { createTag } from "@/db/queries/tags";
import {
  archiveTask,
  changeTaskDue,
  changeTaskDues,
  createTask,
  deleteTask,
  getTaskDetails,
  moveTask,
  setStepCompleted,
  unarchiveTask,
  updateTask,
  type Tag,
  type TaskDetails,
} from "@/db/queries/tasks";
import { getUserId, requireUserId } from "@/lib/auth/session";
import type { PlannedWork } from "@/lib/calendar/planned";
import { fullMessage } from "@/lib/storage-limits";
import {
  changeDueSchema,
  changeDuesSchema,
  moveSchema,
  tagInputSchema,
  taskIdSchema,
  taskInputSchema,
  tickSchema,
} from "@/lib/tasks/input";

/*
 * Every action takes the user from the session and treats its arguments as unknown. An expected
 * problem is returned as a message, because Next.js hides the text of thrown errors in production.
 */

export type ActionError = {
  ok: false;
  error: string;
  /** The name of the form field at fault, so the form can point at it. */
  field?: string;
};
/** Planned and studied time aren't part of the form, so they are not in the version either. */
export type LoadedTask = TaskDetails & { planned: PlannedWork[]; studied: StudyTime | null };
export type ActionResult<T = undefined> = { ok: true; data: T } | ActionError;

const fail = (error: string): ActionError => ({ ok: false, error });
const done = { ok: true, data: undefined } as const;

// A form with text in it must stay open, so these actions don't send the student to the login page.
const SIGNED_OUT = "You're signed out. Sign in again in another tab, then come back and save.";
const CHANGED =
  "This task was changed in another tab or on another device. Copy what you need, then close this and open the task again.";
const NOT_FOUND = "This task is no longer there. It may have been changed in another tab.";
function firstIssue({ issues: [issue] }: z.ZodError): ActionError {
  return { ok: false, error: issue.message, field: issue.path[0]?.toString() };
}

export async function createTaskAction(values: unknown): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const input = taskInputSchema.safeParse(values);
  if (!input.success) return firstIssue(input.error);

  if (await isFull(userId, "tasks")) return fail(fullMessage("tasks"));
  await createTask(userId, input.data);
  refresh();
  return done;
}

/** `version` comes from `loadTaskAction`. */
export async function updateTaskAction(
  taskId: unknown,
  values: unknown,
  version: unknown,
): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const id = taskIdSchema.safeParse(taskId);
  if (!id.success) return fail(NOT_FOUND);
  const input = taskInputSchema.safeParse(values);
  if (!input.success) return firstIssue(input.error);

  // Anything that is not a version matches none, so it can't be used to skip the check.
  const outcome = await updateTask(userId, id.data, input.data, String(version));
  if (outcome === "changed") return fail(CHANGED);
  refresh();
  return outcome === "saved" ? done : fail(NOT_FOUND);
}

/** On failure the board is refreshed too, so it shows where the cards really are. */
export async function moveTaskAction(taskId: unknown, target: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  const move = moveSchema.safeParse(target);
  if (!id.success || !move.success) return fail(NOT_FOUND);

  const moved = await moveTask(userId, id.data, move.data);
  refresh();
  return moved ? done : fail("The board changed in another tab. Try the move again.");
}

/** `change` is `{ from, to }`. The same action undoes it, with the two the other way round. */
export async function changeDueAction(taskId: unknown, change: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  const due = changeDueSchema.safeParse(change);
  if (!id.success || !due.success) return fail(NOT_FOUND);

  const changed = await changeTaskDue(userId, id.data, due.data);
  refresh();
  return changed
    ? done
    : fail("This task was changed in another tab or on another device. Look at it again, then try once more.");
}

/** The same for several tasks: `changes` is a list of `{ taskId, from, to }`. All change, or none. */
export async function changeDuesAction(changes: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const dues = changeDuesSchema.safeParse(changes);
  if (!dues.success) return fail(NOT_FOUND);

  const changed = await changeTaskDues(userId, dues.data);
  refresh();
  return changed
    ? done
    : fail(
        "One of these tasks was changed in another tab or on another device, so none was moved. Look at them again, then try once more.",
      );
}

export async function archiveTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, archiveTask);
}

export async function unarchiveTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, unarchiveTask);
}

export async function deleteTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, deleteTask);
}

/** `tick` is `{ stepId, isCompleted }`. It saves that step alone. */
export async function tickStepAction(taskId: unknown, tick: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  const step = tickSchema.safeParse(tick);
  if (!id.success || !step.success) return fail(NOT_FOUND);

  const { stepId, isCompleted } = step.data;
  const saved = await setStepCompleted(userId, id.data, stepId, isCompleted);
  refresh();
  return saved
    ? done
    : fail("This checklist was changed in another tab or on another device. Close the task and open it again.");
}

/** Loads what the board leaves out, when a task or its edit form opens. */
export async function loadTaskAction(taskId: unknown): Promise<ActionResult<LoadedTask>> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  if (!id.success) return fail(NOT_FOUND);
  const [task, planned, studied] = await Promise.all([
    getTaskDetails(userId, id.data),
    listPlannedFor(userId, id.data),
    getStudyTime(userId, id.data),
  ]);
  return task ? { ok: true, data: { ...task, planned, studied } } : fail(NOT_FOUND);
}

export async function createTagAction(values: unknown): Promise<ActionResult<Tag>> {
  const userId = await getUserId();
  if (!userId) return fail(SIGNED_OUT);
  const input = tagInputSchema.safeParse(values);
  if (!input.success) return firstIssue(input.error);

  if (await isFull(userId, "tags")) return fail(fullMessage("tags"));
  const tag = await createTag(userId, input.data);
  if (!tag) return fail("You already have a tag with this name.");
  refresh();
  return { ok: true, data: tag };
}

async function changeTask(
  taskId: unknown,
  change: (userId: string, taskId: string) => Promise<boolean>,
): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  if (!id.success) return fail(NOT_FOUND);

  const changed = await change(userId, id.data);
  refresh();
  return changed ? done : fail(NOT_FOUND);
}
