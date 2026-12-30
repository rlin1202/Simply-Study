import { useEffect, useState } from "react";

import type { TaskDetails } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";

import { loadTaskAction, type ActionResult } from "./actions";

/** Loads what the board leaves out. Null until the answer is there. */
export function useTaskDetails(taskId: string): ActionResult<TaskDetails> | null {
  const [result, setResult] = useState<ActionResult<TaskDetails> | null>(null);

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
      .then((loaded) => {
        if (isCurrent) setResult(loaded);
      });
    return () => {
      isCurrent = false;
    };
  }, [taskId]);

  return result;
}
