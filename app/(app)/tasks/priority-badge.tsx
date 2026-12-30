import { FlagIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { BoardTask } from "@/db/queries/tasks";

const LABELS = { none: null, low: "Low", medium: "Medium", high: "High" } as const;

/** Nothing for a task without a priority. The word says it, so the color is only an extra. */
export function PriorityBadge({
  priority,
  isShort = false,
}: {
  priority: BoardTask["priority"];
  /** On a card there is only room for the word. Screen readers still get "priority". */
  isShort?: boolean;
}) {
  const label = LABELS[priority];
  if (label === null) return null;
  return (
    <Badge variant={priority === "high" ? "warning" : "neutral"}>
      <FlagIcon aria-hidden />
      {isShort ? (
        <span>
          {label}
          <span className="sr-only"> priority</span>
        </span>
      ) : (
        `${label} priority`
      )}
    </Badge>
  );
}
