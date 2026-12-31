import { CheckIcon, ClockIcon } from "lucide-react";
import { useId } from "react";

import { Badge } from "@/components/ui/badge";
import { insetFocusRing } from "@/components/ui/styles";
import type { WeekGroup, WeekTask } from "@/lib/focus/week";

/** The week's tasks as buttons. Pressing one makes it the task of the session. */
export function WeekTasks({
  week,
  taskId,
  chosenLabel,
  onChoose,
}: {
  week: WeekGroup[];
  taskId: string | null;
  /** What the chosen task says, such as "Working on this". */
  chosenLabel: string;
  onChoose: (taskId: string) => void;
}) {
  const id = useId();
  if (week.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing is due in the next 7 days.</p>;
  }
  return (
    <div className="-mx-2 flex flex-col gap-3">
      {/* A label has spaces, which an id must not have. */}
      {week.map(({ label, tasks }, index) => (
        <section key={label} aria-labelledby={`${id}-${index}`} className="flex flex-col gap-1">
          <h3
            id={`${id}-${index}`}
            className="px-2 text-xs font-medium text-muted-foreground tabular-nums"
          >
            {label}
          </h3>
          <ul className="flex flex-col gap-1">
            {tasks.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  aria-pressed={task.id === taskId}
                  onClick={() => {
                    if (task.id !== taskId) onChoose(task.id);
                  }}
                  className={`${insetFocusRing} flex min-h-11 w-full flex-col items-start justify-center gap-1 rounded-md px-2 py-1.5 text-left hover:bg-accent hover:text-accent-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground`}
                >
                  <span dir="auto" className="text-sm font-medium wrap-anywhere">{task.title}</span>
                  <Detail task={task} chosenLabel={task.id === taskId ? chosenLabel : null} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Detail({ task, chosenLabel }: { task: WeekTask; chosenLabel: string | null }) {
  if (!task.when && !chosenLabel) return null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs font-medium tabular-nums">
      {task.isPastDue ? (
        <Badge variant="danger">
          <ClockIcon aria-hidden />
          Past due · {task.when}
        </Badge>
      ) : (
        task.when && <span>{task.when}</span>
      )}
      {chosenLabel && (
        <span className="flex items-center gap-1">
          <CheckIcon aria-hidden className="size-3.5" />
          {chosenLabel}
        </span>
      )}
    </span>
  );
}
