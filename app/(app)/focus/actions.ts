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
import { createNote, listBlankNotes } from "@/db/queries/notes";
import { isFull } from "@/db/queries/storage";
import { getUserId, requireUserId } from "@/lib/auth/session";
import {
  endSessionSchema,
  idSchema,
  planSchema,
  scratchpadSchema,
  taskLinkSchema,
  type EndSessionInput,
} from "@/lib/focus/input";
import type { ScratchpadAnswer } from "@/lib/focus/scratchpad-saver";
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

/** Null for a signed-out student. Sending them to the login page would drop what they wrote. */
export async function endSession(sessionId: string, input: EndSessionInput) {
  const userId = await getUserId();
  if (!userId) return null;
  const { stoppingPoint, nextAction, scratchpad } = endSessionSchema.parse(input);
  const notes = { stoppingPointNote: stoppingPoint, nextActionNote: nextAction };
  const ended = await endFocusSession(userId, idSchema.parse(sessionId), {
    ...notes,
    scratchpadMd: scratchpad,
  });
  return { ended, notes };
}

export async function saveScratchpad(sessionId: string, text: string): Promise<ScratchpadAnswer> {
  const userId = await getUserId();
  if (!userId) return "signed-out";
  const [id, scratchpad] = [idSchema.parse(sessionId), scratchpadSchema.parse(text)];
  return (await saveFocusScratchpad(userId, id, scratchpad)) ? "saved" : "ended";
}

export async function linkTask(sessionId: string, taskId: string | null) {
  const userId = await requireUserId();
  return linkFocusTask(userId, idSchema.parse(sessionId), taskLinkSchema.parse(taskId));
}

/** Finds or creates an empty note to open beside the timer, or says why there is no room for one. */
export async function createFocusNote(): Promise<{ noteId: string } | { refusal: string }> {
  const userId = await requireUserId();
  const [blank] = await listBlankNotes(userId);
  if (blank) return { noteId: blank.id };
  if (await isFull(userId, "notes")) return { refusal: fullMessage("notes") };
  return { noteId: await createNote(userId) };
}
