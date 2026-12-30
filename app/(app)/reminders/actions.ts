"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import {
  createReminder,
  deleteReminder,
  finishReminder,
  listReminders,
  unfinishReminder,
  updateReminder,
} from "@/db/queries/own-reminders";
import { getUserId, requireUserId } from "@/lib/auth/session";
import { toTiming } from "@/lib/calendar/event-time";
import { toRule } from "@/lib/calendar/repeat";
import { reminderInputSchema, type ReminderInput } from "@/lib/reminders/input";
import type { LoadedReminders } from "@/lib/reminders/latest";
import { ALL_DAY_TIME, isOver, type ReminderWhen } from "@/lib/reminders/times";
import { fullMessage } from "@/lib/storage-limits";

import type { ActionError, ActionResult } from "../tasks/actions";

/*
 * Every action takes the user from the session and treats its arguments as unknown. An expected
 * problem is returned as a message, because Next.js hides the text of thrown errors in production.
 */

const NOT_FOUND: ActionError = {
  ok: false,
  error: "This reminder is no longer there. It may have been changed in another tab.",
};
// A form with text in it must stay open, so saving doesn't send the student to the login page.
const SIGNED_OUT: ActionError = {
  ok: false,
  error: "You're signed out. Sign in again in another tab, then come back and save.",
};
const CHANGED: ActionError = {
  ok: false,
  error:
    "This reminder was changed in another tab or on another device. Copy what you need, then close this and open the reminder again.",
};
const DONE = { ok: true, data: undefined } as const;

const idSchema = z.uuid();
/** Dates arrive as dates, but anyone can call this with anything. */
const momentSchema = z.date().min(new Date("1900-01-01")).max(new Date("2200-01-01"));

/** For a tab that has been open for days. Null when signed out. */
export async function loadRemindersAction(): Promise<LoadedReminders | null> {
  const userId = await getUserId();
  if (!userId) return null;
  const loadedAt = new Date();
  return { reminders: await listReminders(userId, loadedAt), loadedAt };
}

/** Returns the id. */
export async function createReminderAction(values: unknown): Promise<ActionResult<string>> {
  const userId = await getUserId();
  if (!userId) return SIGNED_OUT;
  const input = readInput(values);
  if (!input.ok) return input;

  const now = new Date();
  if (isOver(input.times, now)) return overError(input.times);
  const id = await createReminder(userId, input.data.title, input.times, input.data.byEmail, now);
  if (id === null) return { ok: false, error: fullMessage("reminders") };
  refresh();
  return { ok: true, data: id };
}

/** Returns the id. `version` comes from `listReminders`. */
export async function updateReminderAction(
  reminderId: unknown,
  values: unknown,
  version: unknown,
): Promise<ActionResult<string>> {
  const userId = await getUserId();
  if (!userId) return SIGNED_OUT;
  const id = idSchema.safeParse(reminderId);
  if (!id.success) return NOT_FOUND;
  const input = readInput(values);
  if (!input.ok) return input;

  // Anything that is not a version matches none, so it can't be used to skip the check.
  const outcome = await updateReminder(
    userId,
    id.data,
    String(version),
    input.data.title,
    input.times,
    input.data.byEmail,
    new Date(),
  );
  if (outcome === "missing") return NOT_FOUND;
  if (outcome === "changed") return CHANGED;
  if (outcome === "over") return overError(input.times);
  refresh();
  return { ok: true, data: id.data };
}

/** Marks the time `due` as done. A repeating reminder comes back at its next time. */
export async function finishReminderAction(reminderId: unknown, due: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const [id, moment] = [idSchema.safeParse(reminderId), momentSchema.safeParse(due)];
  const isDone =
    id.success && moment.success && (await finishReminder(userId, id.data, moment.data, new Date()));
  refresh();
  return isDone ? DONE : NOT_FOUND;
}

export async function unfinishReminderAction(reminderId: unknown, due: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const [id, moment] = [idSchema.safeParse(reminderId), momentSchema.safeParse(due)];
  const isBack = id.success && moment.success && (await unfinishReminder(userId, id.data, moment.data));
  refresh();
  return isBack ? DONE : NOT_FOUND;
}

export async function deleteReminderAction(reminderId: unknown): Promise<ActionResult> {
  const userId = await requireUserId();
  const id = idSchema.safeParse(reminderId);
  const isDeleted = id.success && (await deleteReminder(userId, id.data));
  refresh();
  return isDeleted ? DONE : NOT_FOUND;
}

/** Checks the form and turns what it shows into moments. */
function readInput(
  values: unknown,
): { ok: true; data: ReminderInput; times: ReminderWhen } | ActionError {
  const input = reminderInputSchema.safeParse(values);
  if (!input.success) {
    const [issue] = input.error.issues;
    return { ok: false, field: String(issue.path[0] ?? ""), error: issue.message };
  }
  const { data } = input;
  const { day, timeZone, repeat } = data;
  const isAllDay = data.time === "";
  const time = isAllDay ? ALL_DAY_TIME : data.time;
  // A reminder is an event without a length.
  const when = { isAllDay: false, startDay: day, startTime: time, endDay: day, endTime: time };
  const result = toTiming(when, timeZone);
  if (!result.ok) return { ok: false, field: "time", error: result.error };
  const { timing } = result;
  const rule = toRule(repeat, timing);
  if (!rule.ok) return { ok: false, field: "until", error: "The last day is before the first one." };

  const { rrule, rruleUntilAt } = rule;
  const times = { isAllDay, startsAt: timing.startsAt!, timezone: timeZone, rrule, rruleUntilAt };
  return { ok: true, data, times };
}

function overError({ isAllDay, rrule }: ReminderWhen): ActionError {
  if (rrule !== null) return { ok: false, field: "until", error: "All of these times are already over." };
  return isAllDay
    ? { ok: false, field: "day", error: "This day is already over. Choose a later one." }
    : { ok: false, field: "time", error: "This time is already over. Choose a later one." };
}
