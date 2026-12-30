import type { BoardTask } from "@/db/queries/tasks";
import { toDate, toDayNumber } from "@/lib/calendar/days";
import { dayIn } from "@/lib/journal/day";

import { isOverdue } from "./deadline";

export type Priority = BoardTask["priority"];

/** In the order in which they are offered. */
export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
  { value: "none", label: "None" },
];

export const DUE_FILTERS = [
  { value: "late", label: "Past due" },
  { value: "today", label: "Today" },
  { value: "week", label: "Next 7 days" },
  { value: "none", label: "No due date" },
] as const;

export type DueFilter = (typeof DUE_FILTERS)[number]["value"];

/** An empty list, or null, leaves that part out. */
export type TaskFilter = { tagIds: string[]; priorities: Priority[]; due: DueFilter | null };

export const NO_FILTER: TaskFilter = { tagIds: [], priorities: [], due: null };

const PARAMS = { tag: "tag", priority: "priority", due: "due" };

/**
 * Reads the filter from the address, which can hold anything. What isn't known is ignored. So a
 * link with a tag that was deleted meanwhile doesn't leave the board empty.
 */
export function readFilter(params: URLSearchParams, tags: { id: string }[]): TaskFilter {
  const [tagIds, priorities] = [params.getAll(PARAMS.tag), params.getAll(PARAMS.priority)];
  return {
    tagIds: tags.map(({ id }) => id).filter((id) => tagIds.includes(id)),
    priorities: PRIORITIES.map(({ value }) => value).filter((value) => priorities.includes(value)),
    due: DUE_FILTERS.find(({ value }) => value === params.get(PARAMS.due))?.value ?? null,
  };
}

/** Puts the filter into `params` and leaves the rest of the address alone. */
export function writeFilter(params: URLSearchParams, { tagIds, priorities, due }: TaskFilter) {
  for (const name of Object.values(PARAMS)) params.delete(name);
  for (const id of tagIds) params.append(PARAMS.tag, id);
  for (const priority of priorities) params.append(PARAMS.priority, priority);
  if (due) params.set(PARAMS.due, due);
}

/** How many choices are on. 0 means that every task shows. */
export const countChoices = ({ tagIds, priorities, due }: TaskFilter): number =>
  tagIds.length + priorities.length + (due ? 1 : 0);

export type Filterable = Pick<BoardTask, "priority" | "dueDate" | "dueAt" | "status"> & {
  tagIds: string[];
};

/**
 * Whether a task shows. It needs one of the chosen tags, one of the chosen priorities and the
 * chosen due date. O(its tags × chosen tags), and both are few.
 *
 * `now` is null in the server's HTML, which can't know what day it is. The due date counts as soon
 * as the browser takes over.
 */
export function matches(
  task: Filterable,
  { tagIds, priorities, due }: TaskFilter,
  now: number | null,
  timeZone: string,
): boolean {
  if (tagIds.length > 0 && !tagIds.some((id) => task.tagIds.includes(id))) return false;
  if (priorities.length > 0 && !priorities.includes(task.priority)) return false;
  return due === null || now === null || isDue(task, due, now, timeZone);
}

function isDue(task: Filterable, due: DueFilter, now: number, timeZone: string): boolean {
  if (due === "late") return isOverdue(task, now, timeZone);
  const day = task.dueAt ? dayIn(timeZone, task.dueAt) : task.dueDate;
  if (due === "none") return day === null;
  if (day === null) return false;
  const today = dayIn(timeZone, new Date(now));
  // Days in this format sort as text in date order.
  const last = due === "today" ? today : toDate(toDayNumber(today) + 6);
  return day >= today && day <= last;
}
