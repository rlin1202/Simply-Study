"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { changePlannedWork, deletePlannedWork, planWork } from "@/db/queries/planned-work";
import { isFull } from "@/db/queries/storage";
import { getUserId, requireUserId } from "@/lib/auth/session";
import { planSchema } from "@/lib/calendar/planned";
import { fullMessage } from "@/lib/storage-limits";
import { taskIdSchema } from "@/lib/tasks/input";

import type { ActionError, ActionResult } from "./actions";

/*
 * Every action takes the user from the session and treats its arguments as unknown. An expected
 * problem is returned as a message, because Next.js hides the text of thrown errors in production.
 */

const plannedIdSchema = z.uuid();
const fail = (error: string, field?: string): ActionError => ({ ok: false, error, field });
const DONE = { ok: true, data: undefined } as const;
const NOT_FOUND = fail("This is no longer there. It may have been changed in another tab.");

/** Plans time for a task, or changes one that was planned before. */
export async function savePlanAction(
  target: { taskId: unknown } | { plannedId: unknown },
  values: unknown,
): Promise<ActionResult> {
  const userId = await getUserId();
  if (!userId) {
    return fail("You're signed out. Sign in again in another tab, then come back and save.");
  }
  const ids = z
    .union([z.object({ plannedId: plannedIdSchema }), z.object({ taskId: taskIdSchema })])
    .safeParse(target);
  if (!ids.success) return NOT_FOUND;
  const plan = planSchema.safeParse(values);
  if (!plan.success) {
    const [issue] = plan.error.issues;
    return fail(issue.message, issue.path[0]?.toString());
  }

  if ("taskId" in ids.data && (await isFull(userId, "planned times"))) {
    return fail(fullMessage("planned times"));
  }
  const outcome =
    "taskId" in ids.data
      ? await planWork(userId, ids.data.taskId, plan.data)
      : await changePlannedWork(userId, ids.data.plannedId, plan.data);
  // The only time that can't be used is one that the clocks skip.
  if (typeof outcome === "object") return fail(outcome.error, "time");
  refresh();
  return outcome === "saved" ? DONE : NOT_FOUND;
}

/** One that is already gone is a success: another tab did what was asked. */
export async function deletePlanAction(plannedId: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = plannedIdSchema.safeParse(plannedId);
  if (id.success) await deletePlannedWork(userId, id.data);
  refresh();
  return DONE;
}
