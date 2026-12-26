"use server";

import { refresh } from "next/cache";
import type { z } from "zod";

import { isFull } from "@/db/queries/storage";
import { createTag } from "@/db/queries/tags";
import {
  archiveTask,
  createTask,
  deleteTask,
  getTaskDetails,
  moveTask,
  unarchiveTask,
  updateTask,
  type Tag,
  type TaskDetails,
} from "@/db/queries/tasks";
import { requireUserId } from "@/lib/auth/session";
import { fullMessage } from "@/lib/storage-limits";
import { moveSchema, tagInputSchema, taskIdSchema, taskInputSchema } from "@/lib/tasks/input";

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
export type ActionResult<T = undefined> = { ok: true; data: T } | ActionError;

const fail = (error: string): ActionError => ({ ok: false, error });
const done = { ok: true, data: undefined } as const;

const NOT_FOUND = "This task is no longer there. It may have been changed in another tab.";
function firstIssue({ issues: [issue] }: z.ZodError): ActionError {
  return { ok: false, error: issue.message, field: issue.path[0]?.toString() };
}

export async function createTaskAction(values: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const input = taskInputSchema.safeParse(values);
  if (!input.success) return firstIssue(input.error);

  if (await isFull(userId, "tasks")) return fail(fullMessage("tasks"));
  await createTask(userId, input.data);
  refresh();
  return done;
}

export async function updateTaskAction(taskId: unknown, values: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  if (!id.success) return fail(NOT_FOUND);
  const input = taskInputSchema.safeParse(values);
  if (!input.success) return firstIssue(input.error);

  const updated = await updateTask(userId, id.data, input.data);
  refresh();
  return updated ? done : fail(NOT_FOUND);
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

export async function archiveTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, archiveTask);
}

export async function unarchiveTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, unarchiveTask);
}

export async function deleteTaskAction(taskId: unknown): Promise<ActionResult> {
  return changeTask(taskId, deleteTask);
}

/** Loads what the board leaves out, when the edit form opens. */
export async function loadTaskAction(taskId: unknown): Promise<ActionResult<TaskDetails>> {
  const userId = await requireUserId();
  const id = taskIdSchema.safeParse(taskId);
  const task = id.success ? await getTaskDetails(userId, id.data) : null;
  return task ? { ok: true, data: task } : fail(NOT_FOUND);
}

export async function createTagAction(values: unknown): Promise<ActionResult<Tag>> {
  const userId = await requireUserId();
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
