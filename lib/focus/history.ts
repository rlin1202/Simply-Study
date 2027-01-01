import type { HistorySession } from "@/db/queries/focus-history";
import { formatDate } from "@/lib/calendar/agenda";
import { startOfWeek, toDate, toDayNumber } from "@/lib/calendar/days";
import type { DayRange } from "@/lib/calendar/month";
import { dayIn } from "@/lib/journal/day";

import { durationText } from "./display";

/** The week from Monday to Sunday that a day is in. Never one after the current week. */
export function weekOf(day: string, today: string): DayRange {
  const monday = startOfWeek(toDayNumber(day < today ? day : today), 1);
  return { from: toDate(monday), to: toDate(monday + 6) };
}

/** A day in the week before or after, for the arrows. */
export const stepWeek = ({ from }: DayRange, direction: 1 | -1): string =>
  toDate(toDayNumber(from) + 7 * direction);

/** "January 11 to 17". Names the year only if it isn't the current one. */
export function weekTitle({ from, to }: DayRange, today: string): string {
  const year = (day: string) => day.slice(0, 4);
  const month = { month: "long", day: "numeric" } as const;
  const full = { ...month, year: "numeric" } as const;
  if (year(from) !== year(to)) return `${formatDate(from, full)} to ${formatDate(to, full)}`;
  const end = from.slice(5, 7) === to.slice(5, 7) ? formatDate(to, { day: "numeric" }) : formatDate(to, month);
  return `${formatDate(from, month)} to ${end}${year(to) === year(today) ? "" : `, ${year(to)}`}`;
}

export type HistoryDay = { day: string; seconds: number; sessions: HistorySession[] };
export type TaskTime = { taskId: string | null; title: string | null; seconds: number };

export type HistoryWeek = {
  seconds: number;
  /** Always seven, from Monday on. */
  days: HistoryDay[];
  /** The one with the most time first. Sessions without a task are together. */
  tasks: TaskTime[];
};

/**
 * Adds up a week. A session belongs to the day it started on, also when it went on past midnight,
 * so its time is never split. Keeps the order of `sessions` within each day.
 *
 * O(n + t log t) time and O(n) space for n sessions and t tasks.
 */
export function buildHistory(sessions: HistorySession[], week: DayRange, timeZone: string): HistoryWeek {
  const first = toDayNumber(week.from);
  const days = Array.from({ length: 7 }, (_, n): HistoryDay => ({ day: toDate(first + n), seconds: 0, sessions: [] }));
  const byDay = new Map(days.map((day) => [day.day, day]));
  const byTask = new Map<string | null, TaskTime>();
  let seconds = 0;

  for (const session of sessions) {
    const { taskId, taskTitle, workSeconds } = session;
    const day = byDay.get(dayIn(timeZone, session.startedAt));
    if (!day) continue;
    day.sessions.push(session);
    day.seconds += workSeconds;
    seconds += workSeconds;
    const task = byTask.get(taskId);
    if (task) task.seconds += workSeconds;
    else byTask.set(taskId, { taskId, title: taskTitle, seconds: workSeconds });
  }
  return { seconds, days, tasks: [...byTask.values()].sort((a, b) => b.seconds - a.seconds) };
}

/** "3 h 40 min", and for a session of a few seconds "Under 1 min". */
export const studyTimeText = (seconds: number): string =>
  seconds > 0 && seconds < 60 ? "Under 1 min" : durationText(seconds);

/** "1:35", short enough for a bar of the chart. */
export function barLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export const sessionCount = (count: number): string => `${count} ${count === 1 ? "session" : "sessions"}`;
