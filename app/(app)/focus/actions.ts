"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";

import {
  completeFocusPhase,
  endFocusSession,
  finishFocusPhase,
  getActiveFocusSession,
  linkFocusTask,
  pauseFocusSession,
  recordFocusActivity,
  resumeFocusSession,
  saveFocusScratchpad,
  startFocusSession,
  type FocusPlan,
} from "@/db/queries/focus";
import { deleteFocusSession } from "@/db/queries/focus-history";
import { isFull } from "@/db/queries/storage";
import { getUserId, requireUserId } from "@/lib/auth/session";
import {
  endSessionSchema,
  idSchema,
  phaseStartSchema,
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

/** Returns the session, or why there is no room for one. */
export async function startSession(plan: FocusPlan) {
  const userId = await requireUserId();
  const valid = planSchema.parse(plan);
  // One that is open already needs no room.
  if ((await isFull(userId, "focus sessions")) && !(await getActiveFocusSession(userId))) {
    return { refusal: fullMessage("focus sessions") };
  }
  return startFocusSession(userId, valid);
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

/** `phaseStartedAt` names the phase that the student saw when they pressed the button. */
export async function finishPhase(sessionId: string, phaseStartedAt: Date) {
  const userId = await requireUserId();
  return finishFocusPhase(userId, idSchema.parse(sessionId), phaseStartSchema.parse(phaseStartedAt));
}

/**
 * Null for a signed-out student. Sending them to the login page would drop what they wrote. With
 * `changed`, nothing was saved: the student went on elsewhere, and this is the session now.
 */
export async function endSession(sessionId: string, input: EndSessionInput) {
  const userId = await getUserId();
  if (!userId) return null;
  const { stoppingPoint, nextAction, scratchpad, until, seen } = endSessionSchema.parse(input);
  const notes = { stoppingPointNote: stoppingPoint, nextActionNote: nextAction };
  const ended = await endFocusSession(
    userId,
    idSchema.parse(sessionId),
    { ...notes, scratchpadMd: scratchpad ?? undefined },
    new Date(),
    until,
    seen,
  );
  if (ended === "changed") return { ended: false, notes, changed: await getActiveFocusSession(userId) };
  return { ended, notes };
}

/**
 * Sent at most every few minutes. Returns the time that the server noted, or null if it noted none.
 * A signed-out student is not sent to the login page for it.
 */
export async function reportActivity(sessionId: string): Promise<Date | null | "signed-out"> {
  const userId = await getUserId();
  if (!userId) return "signed-out";
  return recordFocusActivity(userId, idSchema.parse(sessionId));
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

/** Deletes a session from the history. One that another tab deleted already is fine too. */
export async function deleteSession(sessionId: string): Promise<void> {
  await deleteFocusSession(await requireUserId(), idSchema.parse(sessionId));
  refresh();
}

/** The id for a new note beside the timer, or why there is no room for one. Its first save creates it. */
export async function createFocusNote(): Promise<{ noteId: string } | { refusal: string }> {
  const userId = await requireUserId();
  if (await isFull(userId, "notes")) return { refusal: fullMessage("notes") };
  return { noteId: randomUUID() };
}
