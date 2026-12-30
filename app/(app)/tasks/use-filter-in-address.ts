import { useSearchParams } from "next/navigation";

import { NO_FILTER, readFilter, writeFilter, type TaskFilter } from "@/lib/tasks/filter";

import { boardHref } from "./use-task-in-address";

/**
 * The filter is kept in the address, so a reload, Back from another page and a bookmark keep it.
 * Changing it adds no step to the history, or Back would undo one tick at a time.
 */
export function useFilterInAddress(tags: { id: string }[]) {
  // The tests have no router, and then there are no parameters.
  const params = useSearchParams();
  return {
    filter: params ? readFilter(params, tags) : NO_FILTER,
    change(filter: TaskFilter) {
      const href = boardHref((next) => writeFilter(next, filter));
      window.history.replaceState(null, "", href);
    },
  };
}
