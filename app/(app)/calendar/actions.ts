"use server";

import { refresh } from "next/cache";

import { createTaskFromEvent, deleteEvent } from "@/db/queries/calendar";
import { requireUserId } from "@/lib/auth/session";
import { eventIdSchema } from "@/lib/calendar/input";

import type { ActionResult } from "../tasks/actions";

/*
 * Every action takes the user from the session and treats its arguments as unknown. An expected
 * problem is returned as a message, because Next.js hides the text of thrown errors in production.
 */

const NOT_FOUND = {
  ok: false,
  error: "This event is no longer there. It may have been changed in another tab.",
} as const;
const DONE = { ok: true, data: undefined } as const;

/** If the event already has a task, that is a success: a second click asked for the same thing. */
export async function createTaskFromEventAction(eventId: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = eventIdSchema.safeParse(eventId);
  if (!id.success) return NOT_FOUND;

  const outcome = await createTaskFromEvent(userId, id.data);
  refresh();
  return outcome === "unavailable" ? NOT_FOUND : DONE;
}

export async function deleteEventAction(eventId: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = eventIdSchema.safeParse(eventId);
  if (!id.success) return NOT_FOUND;

  const deleted = await deleteEvent(userId, id.data);
  refresh();
  return deleted ? DONE : NOT_FOUND;
}
