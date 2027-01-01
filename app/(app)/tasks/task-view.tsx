"use client";

import { cn } from "cn";
import {
  ArchiveIcon,
  ArrowRightIcon,
  CircleAlertIcon,
  EllipsisIcon,
  HourglassIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { StaticText } from "@/components/rich-text/static-text";
import { TagBadge } from "@/components/tag-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { focusRing } from "@/components/ui/styles";
import type { StudyTime } from "@/db/queries/focus-history";
import type { BoardTask, SavedStep, Tag, TaskStatus } from "@/db/queries/tasks";
import { formatDate, formatTime } from "@/lib/calendar/agenda";
import type { PlannedWork } from "@/lib/calendar/planned";
import { sessionCount, studyTimeText } from "@/lib/focus/history";
import { dayIn } from "@/lib/journal/day";
import { splitAtAddresses } from "@/lib/rich-text/inline";
import { COLUMNS } from "@/lib/tasks/board";

import { Deadline } from "./deadline";
import type { PlanTarget } from "./plan-dialog";
import { PriorityBadge } from "./priority-badge";
import { useTaskDetails } from "./use-task-details";

/** The board moves focus here when deleting is cancelled. */
export const VIEW_DELETE_ID = "task-view-delete";

export interface ViewActions {
  onEdit: (task: BoardTask) => void;
  onMoveToColumn: (task: BoardTask, status: TaskStatus) => void;
  onArchive: (task: BoardTask) => void;
  /** Opens the form for time to work on it, with null for a new one. */
  onPlan: (task: BoardTask, planned: PlannedWork | null) => void;
  onDelete: (task: BoardTask) => void;
  /** `onAnswer` is called once it is known whether the server saved it. */
  onTick: (
    taskId: string,
    stepId: string,
    isCompleted: boolean,
    onAnswer: (isSaved: boolean) => void,
  ) => void;
}

/**
 * Everything about one task, to read. On phones it fills the screen.
 *
 * `task` is the card, so what the card shows is there at once, and moving it is seen here too. It
 * is undefined for a task that is not on the board, such as an archived one behind an old link.
 */
export function TaskView({
  taskId,
  task,
  tags,
  timeZone,
  error,
  actions,
  plannedFrom,
  onClose,
  returnFocus,
}: {
  taskId: string;
  task: BoardTask | undefined;
  tags: Tag[];
  timeZone: string;
  /** What went wrong on the board, which is hidden behind this. */
  error: string | null;
  actions: ViewActions;
  /** The form for planned time that was just closed, or null. */
  plannedFrom: PlanTarget | null;
  onClose: () => void;
  /** Called after closing. */
  returnFocus: () => void;
}) {
  const result = useTaskDetails(taskId, task !== undefined);
  const details = result?.ok ? result.data : null;
  const shown = task ?? details;
  const shownTags = task?.tags ?? tags.filter(({ id }) => details?.tagIds.includes(id));
  const status = COLUMNS.find((column) => column.status === shown?.status)?.label;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        // The margin keeps what has the focus clear of the row of buttons, which is 77px high.
        className="pb-0 outline-none max-md:inset-0 [&_:focus-visible]:scroll-mb-24 max-md:h-dvh max-md:max-h-none max-md:w-full max-md:max-w-none max-md:translate-none max-md:rounded-none max-md:border-0 max-md:px-4 max-md:pt-4"
        // The first button is at the end, so a screen reader would skip the task itself.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        onCloseAutoFocus={returnFocus}
        // From the last button, Radix moves the focus to the first link or step without scrolling.
        onFocus={({ target, currentTarget }) => {
          if (target !== currentTarget && target.matches(":focus-visible")) {
            target.scrollIntoView({ block: "nearest" });
          }
        }}
      >
        <div className="flex flex-col gap-3">
          <DialogTitle dir="auto" className="pr-10 text-xl wrap-anywhere">{shown?.title ?? "Task"}</DialogTitle>
          <DialogDescription className="sr-only">
            The deadline, description and checklist of this task.
          </DialogDescription>
          {shown && (
            <>
              <div className="text-sm font-bold tabular-nums empty:hidden">
                <Deadline task={shown} timeZone={timeZone} withWeekday />
              </div>
              <ul aria-label="Status, priority and tags" className="flex flex-wrap gap-2">
                <li>
                  <Badge>{task ? status : "Archived"}</Badge>
                </li>
                {shown.priority !== "none" && (
                  <li>
                    <PriorityBadge priority={shown.priority} />
                  </li>
                )}
                {shownTags.map((tag) => (
                  <li key={tag.id} className="max-w-full">
                    <TagBadge tag={tag} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {result === null && (
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <p role="status" className="sr-only">
              Loading the task
            </p>
            <Skeleton className="h-20" />
            <Skeleton className="h-9 touch:h-11" />
          </div>
        )}
        {result && !result.ok && <Problem>{result.error}</Problem>}
        {details && (
          <>
            <section className="flex flex-col gap-1.5 border-t border-border pt-4">
              <SectionTitle>Description</SectionTitle>
              {details.descriptionMd.trim() ? (
                <div className="rich-text text-sm">
                  <StaticText markdown={details.descriptionMd} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No description.</p>
              )}
            </section>
            <PlannedTimes
              planned={details.planned}
              timeZone={timeZone}
              cameFrom={plannedFrom}
              canAdd={task !== undefined && task.status !== "done"}
              onPlan={task && ((planned) => actions.onPlan(task, planned))}
            />
            {details.studied && <Studied studied={details.studied} timeZone={timeZone} />}
            <Steps
              saved={details.checklist}
              isReadOnly={!task}
              onTick={(stepId, isCompleted, onAnswer) =>
                actions.onTick(taskId, stepId, isCompleted, onAnswer)
              }
            />
          </>
        )}
        {error && <Problem>{error}</Problem>}

        {/* The row of buttons brings the space at the bottom with it. */}
        {!task && <div className="h-2 shrink-0" />}
        {task && (
          // Always in view, also under a long description.
          <div className="sticky bottom-0 -mx-6 mt-auto flex shrink-0 gap-2 border-t border-border bg-popover px-6 py-4 max-md:-mx-4 max-md:px-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))]">
            <Button className="max-md:flex-1" onClick={() => actions.onEdit(task)}>
              <PencilIcon aria-hidden />
              Edit
            </Button>
            <Button
              id={VIEW_DELETE_ID}
              variant="outline"
              className="max-md:flex-1"
              onClick={() => actions.onDelete(task)}
            >
              <Trash2Icon aria-hidden />
              Delete
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More actions" className="ml-auto">
                  <EllipsisIcon aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {COLUMNS.filter((column) => column.status !== task.status).map((column) => (
                  <DropdownMenuItem
                    key={column.status}
                    onSelect={() => actions.onMoveToColumn(task, column.status)}
                  >
                    <ArrowRightIcon aria-hidden />
                    Move to {column.label}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem onSelect={() => actions.onArchive(task)}>
                  <ArchiveIcon aria-hidden />
                  Archive
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-xs font-medium text-muted-foreground tabular-nums">{children}</h3>
);

const Problem = ({ children }: { children: React.ReactNode }) => (
  <Alert variant="destructive">
    <CircleAlertIcon aria-hidden />
    {children}
  </Alert>
);

/** When the student wants to work on it, which is apart from the deadline. */
function PlannedTimes({
  planned,
  timeZone,
  cameFrom,
  canAdd,
  onPlan,
}: {
  planned: PlannedWork[];
  timeZone: string;
  cameFrom: PlanTarget | null;
  canAdd: boolean;
  /** Undefined for a task that can only be read. */
  onPlan: ((planned: PlannedWork | null) => void) | undefined;
}) {
  const section = useRef<HTMLElement>(null);
  // Only when the view opens: the form was closed, and this is where it was opened from.
  const cameFromId = useRef(cameFrom && (cameFrom.planned?.id ?? "new"));
  useEffect(() => {
    if (cameFromId.current === null) return;
    const buttons = [...(section.current?.querySelectorAll<HTMLElement>("[data-plan]") ?? [])];
    // One that was removed has no button anymore. The last button is the one for a new time.
    const button = buttons.find(({ dataset }) => dataset.plan === cameFromId.current) ?? buttons.at(-1);
    button?.focus();
  }, []);
  if (planned.length === 0 && !canAdd) return null;
  return (
    <section ref={section} className="flex flex-col gap-1.5">
      <SectionTitle>Planned time</SectionTitle>
      {planned.length > 0 && (
        <ul className="flex flex-col">
          {planned.map((work) => {
            const text = plannedLabel(work, timeZone);
            return (
              <li key={work.id} className="flex min-h-9 items-center gap-3 text-sm tabular-nums">
                <HourglassIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">{text}</span>
                {onPlan && (
                  <Button
                    variant="ghost"
                    size="icon"
                    data-plan={work.id}
                    aria-label={`Change planned time: ${text}`}
                    onClick={() => onPlan(work)}
                  >
                    <PencilIcon aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canAdd && (
        <Button variant="outline" data-plan="new" className="self-start" onClick={() => onPlan?.(null)}>
          <HourglassIcon aria-hidden />
          Plan time
        </Button>
      )}
    </section>
  );
}

/** The time of the focus sessions that were linked to it. */
function Studied({ studied, timeZone }: { studied: StudyTime; timeZone: string }) {
  const { seconds, sessions, lastStartedAt } = studied;
  const day = formatDate(dayIn(timeZone, lastStartedAt), {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return (
    <section className="flex flex-col gap-1.5 text-sm tabular-nums">
      <SectionTitle>Study time</SectionTitle>
      <p>
        <span>
          {studyTimeText(seconds)} in {sessionCount(sessions)}
        </span>
        <span className="block text-muted-foreground">
          Last one {day}, {formatTime(lastStartedAt, timeZone)}
        </span>
      </p>
    </section>
  );
}

function plannedLabel({ startsAt, endsAt }: PlannedWork, timeZone: string): string {
  const day = formatDate(dayIn(timeZone, startsAt), { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${formatTime(startsAt, timeZone)} to ${formatTime(endsAt, timeZone)}`;
}

function Steps({
  saved,
  isReadOnly,
  onTick,
}: {
  saved: SavedStep[];
  isReadOnly: boolean;
  onTick: (stepId: string, isCompleted: boolean, onAnswer: (isSaved: boolean) => void) => void;
}) {
  const id = useId();
  const [steps, setSteps] = useState(saved);
  /** What the server has for each step that was ticked here, and how many answers are missing. */
  const known = useRef(new Map<string, { isCompleted: boolean; waiting: number }>());
  if (steps.length === 0) return null;

  const mark = (stepId: string, isCompleted: boolean) =>
    setSteps((current) =>
      current.map((step) => (step.id === stepId ? { ...step, isCompleted } : step)),
    );

  function tick(step: SavedStep, isCompleted: boolean) {
    const server = known.current.get(step.id) ?? { isCompleted: step.isCompleted, waiting: 0 };
    known.current.set(step.id, server);
    server.waiting++;
    mark(step.id, isCompleted);
    // Next.js runs actions one after the other, so the answers arrive in the order of the clicks.
    onTick(step.id, isCompleted, (isSaved) => {
      server.waiting--;
      if (isSaved) server.isCompleted = isCompleted;
      // With a later click on its way, that one decides.
      if (server.waiting === 0) mark(step.id, server.isCompleted);
    });
  }

  return (
    <section className="flex flex-col gap-1.5">
      <SectionTitle>
        Checklist · {steps.filter(({ isCompleted }) => isCompleted).length} of {steps.length}
      </SectionTitle>
      <ul className="flex flex-col">
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-3">
            <Checkbox
              id={`${id}-${step.id}`}
              checked={step.isCompleted}
              disabled={isReadOnly}
              onCheckedChange={(checked) => tick(step, checked === true)}
            />
            <label
              htmlFor={`${id}-${step.id}`}
              className={cn(
                "flex min-h-9 min-w-0 flex-1 items-center py-1.5 text-sm touch:min-h-11",
                step.isCompleted && "text-muted-foreground line-through",
              )}
            >
              <span dir="auto" className="min-w-0 wrap-anywhere">
                {splitAtAddresses(step.title).map(({ text, href }, i) =>
                  href ? (
                    // Inside a label, a click on a link opens it and doesn't tick the step.
                    <a
                      key={i}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className={`${focusRing} rounded-sm text-primary underline underline-offset-2`}
                    >
                      {text}
                    </a>
                  ) : (
                    text
                  ),
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
