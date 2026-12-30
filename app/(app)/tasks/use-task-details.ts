import { useEffect, useState } from "react";

import type { TaskDetails } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";

import { loadTaskAction, type ActionResult } from "./actions";

/**
 * Loads what the board leaves out. Null until the answer is there. When the task leaves the board,
 * it loads again: another tab may have archived it, or deleted it.
 */
export function useTaskDetails(taskId: string, isOnBoard = true): ActionResult<TaskDetails> | null {
  const [loaded, setLoaded] = useState<{ isOnBoard: boolean; result: ActionResult<TaskDetails> } | null>(null);

  useEffect(() => {
    // Ignores the answer if the dialog was closed before it arrived.
    let isCurrent = true;
    loadTaskAction(taskId)
      .catch((reason) => ({
        ok: false as const,
        error: actionError(
          reason,
          "This task couldn't load. Check your connection, then open it again.",
        ),
      }))
      .then((result) => {
        if (isCurrent) setLoaded({ isOnBoard, result });
      });
    return () => {
      isCurrent = false;
    };
  }, [taskId, isOnBoard]);

  return loaded?.isOnBoard === isOnBoard ? loaded.result : null;
}
