import type { BoardTask, TaskStatus } from "@/db/queries/tasks";

import type { Move } from "./input";

export const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "To-Do" },
  { status: "in_progress", label: "In-Progress" },
  { status: "done", label: "Complete" },
];

export type BoardChange =
  | { type: "move"; id: string; to: Move }
  | { type: "due"; id: string; to: Pick<BoardTask, "dueDate" | "dueAt"> }
  /** One step of the checklist was ticked, or unticked. */
  | { type: "step"; id: string; isCompleted: boolean }
  | { type: "remove"; id: string };

/**
 * The board after a change, computed the same way as the server will, so a card moves at once
 * instead of after the round trip. O(n): it copies the list once.
 *
 * The list keeps each column's cards in order. The order between columns does not matter.
 */
export function applyChange(tasks: BoardTask[], change: BoardChange): BoardTask[] {
  const task = tasks.find(({ id }) => id === change.id);
  if (!task) return tasks;

  if (change.type === "due") {
    return tasks.map((other) => (other === task ? { ...task, ...change.to } : other));
  }
  if (change.type === "step") {
    const checklistDone = task.checklistDone + (change.isCompleted ? 1 : -1);
    return tasks.map((other) => (other === task ? { ...task, checklistDone } : other));
  }
  const others = tasks.filter(({ id }) => id !== change.id);
  if (change.type === "remove") return others;

  const { status, afterId } = change.to;
  // Not found gives -1, so a missing anchor puts the card first. The server refuses that move.
  const at = afterId === null ? 0 : others.findIndex(({ id }) => id === afterId) + 1;
  return others.toSpliced(at, 0, { ...task, status });
}

/** Every card costs time to draw, and finished tasks pile up over a semester. */
export const MAX_FINISHED = 50;

/**
 * The `max` tasks of Complete that were finished last, still in the order of the column. O(n log n)
 * for the sort.
 *
 * It goes by time and not by place, so a card that was just finished shows wherever it was dropped.
 * Moves only name the card above, so they also work with hidden cards in between.
 */
export function newestFinished(column: BoardTask[], max = MAX_FINISHED): BoardTask[] {
  if (column.length <= max) return column;
  // Until the server has answered, a card that was just moved here has no time yet.
  const finishedAt = (task: BoardTask) => task.completedAt?.getTime() ?? Infinity;
  const oldestShown = column.map(finishedAt).sort((a, b) => b - a)[max - 1];
  const newer = column.filter((task) => finishedAt(task) > oldestShown).length;
  // Several can have the same time, so take only as many of those as there is room for.
  let room = max - newer;
  return column.filter((task) => {
    const time = finishedAt(task);
    return time > oldestShown || (time === oldestShown && room-- > 0);
  });
}

/** The targets for "Move up" and "Move down", or null where the card cannot go further. */
export function neighbourMoves(column: BoardTask[], id: string): { up: Move | null; down: Move | null } {
  const at = column.findIndex((task) => task.id === id);
  if (at === -1) return { up: null, down: null };
  const { status } = column[at];
  return {
    // Going up one place means landing below the card two places up.
    up: at === 0 ? null : { status, afterId: column[at - 2]?.id ?? null },
    down: at === column.length - 1 ? null : { status, afterId: column[at + 1].id },
  };
}

/**
 * Where a card dropped at height `y` goes: below the last card whose middle is above that point,
 * or at the top when there is none. O(n) in the cards of one column.
 */
export function dropAfter(
  cards: { id: string; top: number; height: number }[],
  y: number,
): string | null {
  return cards.findLast(({ top, height }) => top + height / 2 < y)?.id ?? null;
}
