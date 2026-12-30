import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

const PARAM = "task";

export const taskHref = (taskId: string) => `/tasks?${PARAM}=${taskId}`;

/** The board's address after `change`. The rest of it, such as a filter, stays. */
export function boardHref(change: (params: URLSearchParams) => void): string {
  const params = new URLSearchParams(window.location.search);
  change(params);
  return params.size > 0 ? `/tasks?${params}` : "/tasks";
}

const boardWithoutTask = () => boardHref((params) => params.delete(PARAM));

/**
 * The open task is kept in the address, so the Back button closes it and other pages can link to
 * it. The board already has its data, so the address changes without asking the server.
 */
export function useTaskInAddress() {
  // The tests have no router, and then there are no parameters.
  const taskId = useSearchParams()?.get(PARAM) ?? null;
  /** Whether opening it added a step to the history, which Back can take away again. */
  const hasOwnStep = useRef(false);

  useEffect(() => {
    // Next.js keeps this page while another one shows, and the next task may come from a link there.
    if (taskId === null) hasOwnStep.current = false;
  }, [taskId]);

  return {
    taskId,
    open(id: string) {
      hasOwnStep.current = true;
      window.history.pushState(null, "", boardHref((params) => params.set(PARAM, id)));
    },
    close() {
      if (hasOwnStep.current) window.history.back();
      else window.history.replaceState(null, "", boardWithoutTask());
    },
    /**
     * Going back happens a moment later and would interrupt an action that has just started. Use
     * this one before an action. It leaves one step in the history that changes nothing.
     */
    closeNow() {
      window.history.replaceState(null, "", boardWithoutTask());
    },
  };
}
