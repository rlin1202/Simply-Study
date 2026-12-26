"use server";

import {
  completeFocusPhase,
  endFocusSession,
  linkFocusTask,
  pauseFocusSession,
  resumeFocusSession,
  saveFocusScratchpad,
  startFocusSession,
  type FocusPlan,
} from "@/db/queries/focus";
import { createNote } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import { requireUserId } from "@/lib/auth/session";
import {
  endSessionSchema,
  idSchema,
  planSchema,
  scratchpadSchema,
  taskLinkSchema,
  type EndSessionInput,
} from "@/lib/focus/input";
import { fullMessage } from "@/lib/storage-limits";

/*
 * Each action takes the user from the session cookie and checks its arguments. The screen never
 * sends an invalid value, so one throws instead of returning a message. Pausing, resuming and
 * completing return null once a session is over.
 */

export async function startSession(plan: FocusPlan) {
  return startFocusSession(await requireUserId(), planSchema.parse(plan));
}

export async function pauseSession(sessionId: string) {
  return pauseFocusSession(await requireUserId(), idSchema.parse(sessionId));
}

export async function resumeSession(sessionId: string) {
  return resumeFocusSession(await requireUserId(), idSchema.parse(sessionId));
}

export async function completePhase(sessionId: string) {
  return completeFocusPhase(await requireUserId(), idSchema.parse(sessionId));
}

export async function endSession(sessionId: string, input: EndSessionInput) {
  const userId = await requireUserId();
  const { stoppingPoint, nextAction, scratchpad } = endSessionSchema.parse(input);
  const notes = { stoppingPointNote: stoppingPoint, nextActionNote: nextAction };
  const ended = await endFocusSession(userId, idSchema.parse(sessionId), {
    ...notes,
    scratchpadMd: scratchpad,
  });
  return { ended, notes };
}

export async function saveScratchpad(sessionId: string, text: string) {
  const userId = await requireUserId();
  return saveFocusScratchpad(userId, idSchema.parse(sessionId), scratchpadSchema.parse(text));
}

export async function linkTask(sessionId: string, taskId: string | null) {
  const userId = await requireUserId();
  return linkFocusTask(userId, idSchema.parse(sessionId), taskLinkSchema.parse(taskId));
}

/** Creates an empty note to open beside the timer, or says why there is no room for one. */
export async function createFocusNote(): Promise<{ noteId: string } | { refusal: string }> {
  const userId = await requireUserId();
  if (await isFull(userId, "notes")) return { refusal: fullMessage("notes") };
  return { noteId: await createNote(userId) };
}
