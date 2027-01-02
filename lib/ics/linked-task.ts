import type { EventTiming } from "./types";

/** At most one is set, as the CHECK on `tasks` requires. */
export type TaskDue = { dueDate: string | null; dueAt: Date | null };

/**
 * The due date of a task made from an event. Use it when creating the task too: moving the
 * task later relies on both giving the same answer.
 */
export const dueFromEvent = (event: EventTiming): TaskDue =>
  event.isAllDay
    ? { dueDate: event.startDate, dueAt: null }
    : { dueDate: null, dueAt: event.startsAt };

/**
 * Decides whether a linked task follows its event to a new date. Returns the new due date, or
 * null to leave the task alone. A task that no longer matches the event's old date was edited
 * by the user, and their choice wins, including when they cleared the date.
 */
export function movedTaskDue(
  task: TaskDue,
  before: EventTiming,
  after: EventTiming,
): TaskDue | null {
  const next = dueFromEvent(after);
  if (!isSameDue(task, dueFromEvent(before)) || isSameDue(task, next)) return null;
  return next;
}

export const isSameDue = (a: TaskDue, b: TaskDue): boolean =>
  a.dueDate === b.dueDate && a.dueAt?.getTime() === b.dueAt?.getTime();
