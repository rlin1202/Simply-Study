"use client";

import { cn } from "cn";
import { ArchiveIcon, CircleAlertIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { TasksArt } from "@/components/illustrations/section-icons";
import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BoardTask, Due, Tag, TaskStatus } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { formatDate } from "@/lib/calendar/agenda";
import { followUndo } from "@/lib/focus-after-undo";
import { focusFirst } from "@/lib/focus-first";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { dayIn } from "@/lib/journal/day";
import { useNow } from "@/lib/hooks/use-now";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import {
  applyChange,
  COLUMNS,
  dropAfter,
  neighbourMoves,
  newestFinished,
  type BoardChange,
} from "@/lib/tasks/board";
import { matches, NO_FILTER, type Filterable } from "@/lib/tasks/filter";
import type { Move, TaskFormValues } from "@/lib/tasks/input";
import { dueChange, dueOn } from "@/lib/tasks/new-date";

import {
  archiveTaskAction,
  changeDueAction,
  deleteTaskAction,
  moveTaskAction,
  tickStepAction,
  unarchiveTaskAction,
  type ActionResult,
} from "./actions";
import { DeleteDialog } from "./delete-dialog";
import { FILTER_ID, FilterBar } from "./filter-bar";
import { cardMenuId, cardTitleId, TaskCard, type CardActions } from "./task-card";
import { TaskDialog } from "./task-dialog";
import { PlanDialog, type PlanTarget } from "./plan-dialog";
import { TaskView, VIEW_DELETE_ID, type ViewActions } from "./task-view";
import { useFilterInAddress } from "./use-filter-in-address";
import { useTaskInAddress } from "./use-task-in-address";

const NEW_TASK_ID = "new-task";
/** Reading a message and reaching its button takes longer than the usual 4 seconds. */
const UNDO_TIME = 10_000;
const UNREACHABLE = "That didn't save. Check your connection and try again.";

export function Board({
  tasks: savedTasks,
  tags,
  timeZone,
}: {
  tasks: BoardTask[];
  tags: Tag[];
  timeZone: string;
}) {
  // Shows a change at once. When the action ends, React drops this copy and uses `savedTasks`,
  // so a move that the server refused goes back by itself.
  const [tasks, showChange] = useOptimistic(savedTasks, applyChange);
  const [isSaving, startTransition] = useTransition();
  useLeaveWarning(isSaving);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [dialog, setDialog] = useState<{ taskId: string | null } | null>(null);
  const [planning, setPlanning] = useState<PlanTarget | null>(null);
  /** Set when the view comes back from that form, to go on where the student was. */
  const [plannedFrom, setPlannedFrom] = useState<PlanTarget | null>(null);
  const view = useTaskInAddress();
  // Back closes the view, and the form that was opened from it.
  if (planning && view.taskId !== planning.taskId) setPlanning(null);
  if (plannedFrom && view.taskId !== plannedFrom.taskId) setPlannedFrom(null);
  const { filter, change: changeFilter } = useFilterInAddress(tags);
  const now = useNow();
  const [deleting, setDeleting] = useState<{ task: BoardTask; isInView: boolean } | null>(null);
  // Back closes the view, and the question that was asked in it.
  if (deleting?.isInView && view.taskId !== deleting.task.id) setDeleting(null);
  const [openColumn, setOpenColumn] = useState<TaskStatus>("todo");
  const [dragged, setDragged] = useState<BoardTask | null>(null);
  const [dropTarget, setDropTarget] = useState<Move | null>(null);
  /** The task that Undo is bringing back. */
  const restored = useRef<{ id: string; focus: ReturnType<typeof followUndo> } | null>(null);
  const lastMove = useRef<{ taskId: string; hasFocused: boolean; neighbours: string[] } | null>(null);
  /** For Undo, which is pressed long after the render that its message comes from. */
  const latestTasks = useRef(tasks);
  // What to focus when a dialog closes. The menu item that opened it is gone by then.
  const dialogOpener = useRef([NEW_TASK_ID]);

  const isShown = (task: Filterable) => matches(task, filter, now, timeZone);
  const shownTasks = tasks.filter((task) => isShown({ ...task, tagIds: task.tags.map(({ id }) => id) }));
  const isFiltered = shownTasks.length < tasks.length;
  /** Without the cards that the filter hides. */
  const shownColumn = (status: TaskStatus) => shownTasks.filter((task) => task.status === status);

  // A card that changes column is drawn again as a new element, which loses keyboard focus. If
  // the server refuses the move, that happens a second time on the way back.
  useEffect(() => {
    const move = lastMove.current;
    if (move === null) return;
    if (move.hasFocused) {
      const isFocusLost = document.activeElement === document.body;
      if (!isFocusLost) return;
      lastMove.current = null;
    }
    move.hasFocused = true;
    // On phones the card is now under a tab that is not open. The card that took its place is where
    // the student was looking, while the tabs can be far up the page.
    focusFirst(...[move.taskId, ...move.neighbours].map(cardMenuId), tabId(openColumn));
  }, [tasks, openColumn]);

  useEffect(() => {
    latestTasks.current = tasks;
  }, [tasks]);

  useEffect(() => {
    const back = restored.current;
    if (back === null || !tasks.some((task) => task.id === back.id)) return;
    restored.current = null;
    back.focus(cardMenuId(back.id), tabId(openColumn));
  });

  useFocusFallback(shownTasks.length, NEW_TASK_ID);

  function run(
    change: BoardChange,
    action: () => Promise<ActionResult>,
    onDone?: () => void,
    onError: (message: string) => void = setError,
  ) {
    setError(null);
    startTransition(async () => {
      showChange(change);
      try {
        const result = await action();
        if (result.ok) onDone?.();
        else onError(result.error);
      } catch (reason) {
        onError(actionError(reason, UNREACHABLE));
      }
    });
  }

  function move(task: BoardTask, to: Move, onDone?: () => void) {
    const before = shownColumn(task.status).map(({ id }) => id);
    const at = before.indexOf(task.id);
    const neighbours = [...before.slice(at + 1, at + 2), ...before.slice(Math.max(at - 1, 0), at)];
    lastMove.current = { taskId: task.id, hasFocused: false, neighbours };
    // Counted as the student sees it, without hidden cards.
    const isVisible = new Set(shownTasks.map(({ id }) => id));
    const column = applyChange(tasks, { type: "move", id: task.id, to }).filter(
      ({ id, status }) => status === to.status && isVisible.has(id),
    );
    const place = column.findIndex(({ id }) => id === task.id) + 1;
    const label = COLUMNS.find(({ status }) => status === to.status)?.label;
    setAnnouncement(`${task.title} moved to ${label}, ${place} of ${column.length}`);
    run({ type: "move", id: task.id, to }, () => moveTaskAction(task.id, to), () => {
      lastMove.current = null;
      onDone?.();
    });
  }

  /**
   * Below all cards of that column, hidden ones too. In Complete it goes to the top, where "Done" on
   * Home puts it too, because the last things that were finished are the ones to look at.
   */
  function moveToColumn(task: BoardTask, status: TaskStatus, onDone?: () => void) {
    const last = tasks.findLast((other) => other.status === status)?.id ?? null;
    move(task, { status, afterId: status === "done" ? null : last }, onDone);
  }

  const actions: CardActions = {
    onOpen: (task) => {
      // An old message has nothing to do with this task, and the view would show it again.
      setError(null);
      view.open(task.id);
    },
    onEdit: (task) => {
      dialogOpener.current = [cardMenuId(task.id)];
      setDialog({ taskId: task.id });
    },
    onNewDate: (task, day) => {
      const page = location.pathname;
      changeDue(task, task, dueOn(day), () =>
        toast.success(`Due ${formatDate(day, { weekday: "long", month: "short", day: "numeric" })}`, {
          action: { label: "Undo", onClick: () => undoNewDate(task, day, page) },
          duration: UNDO_TIME,
        }),
      );
    },
    onMove: move,
    onMoveToColumn: (task, status) => {
      const page = location.pathname;
      const column = tasks.filter((other) => other.status === task.status).map(({ id }) => id);
      const idsAbove = column.slice(0, column.indexOf(task.id));
      moveToColumn(task, status, () => {
        // Phones show one column at a time, so there the card is gone from the screen.
        if (document.getElementById(cardMenuId(task.id))?.offsetParent) return;
        const label = COLUMNS.find((column) => column.status === status)?.label;
        toast.success(`Moved to ${label}`, {
          action: { label: "Undo", onClick: () => undoMove(task, status, idsAbove, page) },
          duration: UNDO_TIME,
        });
      });
    },
    onArchive: (task) => {
      const page = location.pathname;
      run({ type: "remove", id: task.id }, () => archiveTaskAction(task.id), () =>
        toast.success("Task archived", {
          action: { label: "Undo", onClick: () => undoArchive(task, page) },
          duration: UNDO_TIME,
        }),
      );
    },
    onDelete: (task) => {
      dialogOpener.current = [cardMenuId(task.id)];
      setDeleting({ task, isInView: false });
    },
  };

  const viewActions: ViewActions = {
    // The view comes back when the form closes, with what was saved.
    onEdit: (task) => {
      dialogOpener.current = [cardTitleId(task.id)];
      setDialog({ taskId: task.id });
    },
    onMoveToColumn: (task, status) => {
      // The view shows the new column, so it needs no message.
      moveToColumn(task, status);
      // The focus stays in the view instead of following the card.
      lastMove.current = null;
    },
    onArchive: (task) => {
      view.closeNow();
      actions.onArchive(task);
    },
    onPlan: (task, planned) => {
      dialogOpener.current = [cardTitleId(task.id)];
      setPlanning({ taskId: task.id, title: task.title, planned });
    },
    onDelete: (task) => {
      dialogOpener.current = [VIEW_DELETE_ID, cardTitleId(task.id)];
      setDeleting({ task, isInView: true });
    },
    onTick: (taskId, stepId, isCompleted, onAnswer) =>
      run(
        { type: "step", id: taskId, isCompleted },
        () => tickStepAction(taskId, { stepId, isCompleted }),
        () => onAnswer(true),
        (message) => {
          setError(message);
          onAnswer(false);
        },
      ),
  };

  function changeDue(
    task: BoardTask,
    from: Due,
    to: Due,
    onDone: () => void,
    onError?: (message: string) => void,
  ) {
    run({ type: "due", id: task.id, to }, () => changeDueAction(task.id, dueChange(from, to)), onDone, onError);
  }

  /** The board may be on another page by now, so the answer goes where the button was. */
  const undoFailed = (problem: string) => {
    restored.current = null;
    toast.error(problem, { duration: UNDO_TIME });
  };

  /** The message stays when the student goes to another page. The focus is not taken from there. */
  const willRestore = (task: BoardTask, page: string, focus: ReturnType<typeof followUndo>) => {
    if (location.pathname === page) restored.current = { id: task.id, focus };
  };

  function undoNewDate(task: BoardTask, day: string, page: string) {
    const focus = followUndo();
    changeDue(
      task,
      dueOn(day),
      task,
      () => {
        willRestore(task, page, focus);
        setAnnouncement(`${task.title} has its old date again`);
      },
      undoFailed,
    );
  }

  /** Puts the card below the nearest one that was above it and is still in that column. */
  function undoMove(task: BoardTask, from: TaskStatus, idsAbove: string[], page: string) {
    const focus = followUndo();
    const { status } = task;
    const inColumn = new Set(latestTasks.current.filter((other) => other.status === status).map(({ id }) => id));
    const to = { status, afterId: idsAbove.findLast((id) => inColumn.has(id)) ?? null, from };
    run(
      { type: "move", id: task.id, to },
      () => moveTaskAction(task.id, to),
      () => {
        willRestore(task, page, focus);
        setAnnouncement(`${task.title} is back in ${COLUMNS.find((column) => column.status === status)?.label}`);
      },
      undoFailed,
    );
  }

  function undoArchive(task: BoardTask, page: string) {
    const focus = followUndo();
    startTransition(async () => {
      try {
        const result = await unarchiveTaskAction(task.id);
        if (result.ok) {
          willRestore(task, page, focus);
          setAnnouncement(`${task.title} is back on the board`);
        } else undoFailed(result.error);
      } catch (reason) {
        undoFailed(actionError(reason, UNREACHABLE));
      }
    });
  }

  const drag: ColumnDrag = {
    dragged,
    onStart: setDragged,
    onOver: (to) => {
      // This fires many times a second. Returning the same object skips the render.
      setDropTarget((current) =>
        current?.status === to.status && current.afterId === to.afterId ? current : to,
      );
    },
    onLeave: () => setDropTarget(null),
    onDrop: (to) => {
      if (!dragged) return;
      const column = shownColumn(to.status);
      const at = column.findIndex(({ id }) => id === dragged.id);
      // Dropping a card where it already is should not write to the database.
      if (at === -1 || (column[at - 1]?.id ?? null) !== to.afterId) move(dragged, to);
    },
    onEnd: () => {
      setDragged(null);
      setDropTarget(null);
    },
  };

  /** The form was saved. The message says so when the filter hides the task, or it would seem lost. */
  function saved({ dueDate, dueAt, priority, tagIds }: TaskFormValues) {
    const task = tasks.find(({ id }) => id === dialog?.taskId);
    // A new task goes to To-Do, which on phones may not be the open tab.
    if (!task) setOpenColumn("todo");
    const message = task ? "Task saved" : "Task added";
    const due = { dueDate, dueAt: dueAt === null ? null : new Date(dueAt) };
    if (isShown({ ...due, priority, tagIds, status: task?.status ?? "todo" })) {
      toast.success(message);
      return;
    }
    toast.success(`${message}. The filter hides it.`, {
      action: {
        label: "Clear filter",
        onClick: () => {
          const focus = followUndo();
          // The message stays when the student goes to another page.
          if (location.pathname !== "/tasks") return;
          changeFilter(NO_FILTER);
          focus(FILTER_ID);
        },
      },
      duration: UNDO_TIME,
    });
  }

  function closePlanning() {
    setPlannedFrom(planning);
    setPlanning(null);
  }

  const returnFocus = () => focusFirst(...dialogOpener.current, NEW_TASK_ID);

  const newTaskButton = (
    <Button
      id={NEW_TASK_ID}
      onClick={() => {
        dialogOpener.current = [NEW_TASK_ID];
        setDialog({ taskId: null });
      }}
    >
      <PlusIcon aria-hidden />
      New task
    </Button>
  );

  return (
    <AppPage title="Tasks" action={tasks.length > 0 && newTaskButton}>
      {/* A menu hides the page from screen readers until it has closed, and a change in a hidden
          part is not read. It leaves out parts that have aria-live themselves. */}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {/* The view shows it too, and a screen reader would read both. */}
      {error && !view.taskId && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      {tasks.length === 0 ? (
        <EmptyState
          icon={TasksArt}
          heading="No tasks yet"
          guidance="Add your first task, then move it across the board as you work."
          action={newTaskButton}
        />
      ) : (
        <Tabs value={openColumn} onValueChange={(value) => setOpenColumn(value as TaskStatus)}>
          <FilterBar
            filter={filter}
            onChange={changeFilter}
            tags={tags}
            shown={shownTasks.length}
            total={tasks.length}
          />
          <TabsList aria-label="Columns" className="mb-3 md:hidden">
            {COLUMNS.map(({ status, label }) => (
              <TabsTrigger key={status} id={tabId(status)} value={status}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="grid items-start gap-4 md:grid-cols-3">
            {COLUMNS.map(({ status, label }) => (
              // Always rendered: phones show one column at a time and larger screens show all.
              <TabsContent
                key={status}
                value={status}
                forceMount
                aria-labelledby={`column-${status}`}
                tabIndex={-1}
                className="min-w-0 data-[state=inactive]:max-md:hidden"
              >
                <Column
                  status={status}
                  label={label}
                  tasks={shownColumn(status)}
                  isFiltered={isFiltered}
                  actions={actions}
                  timeZone={timeZone}
                  drag={drag}
                  dropAfterId={dropTarget?.status === status ? dropTarget.afterId : undefined}
                />
              </TabsContent>
            ))}
          </div>
        </Tabs>
      )}
      <Link href="/tasks/archived" className={cn(buttonVariants({ variant: "ghost" }), "mt-6 self-start")}>
        <ArchiveIcon aria-hidden />
        Archived tasks
      </Link>
      {view.taskId && !dialog && !planning && (
        <TaskView
          key={view.taskId}
          taskId={view.taskId}
          task={tasks.find(({ id }) => id === view.taskId)}
          tags={tags}
          timeZone={timeZone}
          error={error}
          actions={viewActions}
          plannedFrom={plannedFrom}
          onClose={view.close}
          // On phones its card can be under a tab that is not open.
          returnFocus={() => focusFirst(cardTitleId(view.taskId!), tabId(openColumn), NEW_TASK_ID)}
        />
      )}
      {planning && (
        // The view comes back when this closes, with the time that was planned.
        <PlanDialog
          target={planning}
          day={dayIn(timeZone, new Date())}
          timeZone={timeZone}
          onClose={closePlanning}
          onSaved={closePlanning}
          returnFocus={returnFocus}
        />
      )}
      {dialog && (
        <TaskDialog
          key={dialog.taskId ?? "new"}
          taskId={dialog.taskId}
          tags={tags}
          timeZone={timeZone}
          onClose={() => setDialog(null)}
          onSaved={saved}
          returnFocus={returnFocus}
        />
      )}
      <DeleteDialog
        task={deleting?.task ?? null}
        onCancel={() => setDeleting(null)}
        onConfirm={(task) => {
          setDeleting(null);
          if (view.taskId) view.closeNow();
          run({ type: "remove", id: task.id }, () => deleteTaskAction(task.id), () =>
            toast.success("Task deleted"),
          );
        }}
        returnFocus={returnFocus}
      />
    </AppPage>
  );
}

const tabId = (status: TaskStatus) => `tab-${status}`;

interface ColumnDrag {
  dragged: BoardTask | null;
  onStart: (task: BoardTask) => void;
  onOver: (to: Move) => void;
  onLeave: () => void;
  onDrop: (to: Move) => void;
  onEnd: () => void;
}

function Column({
  status,
  label,
  tasks,
  isFiltered,
  actions,
  timeZone,
  drag,
  dropAfterId,
}: {
  status: TaskStatus;
  label: string;
  tasks: BoardTask[];
  /** Whether the filter hides any card of the board. */
  isFiltered: boolean;
  actions: CardActions;
  timeZone: string;
  /** Dragging is an extra for a mouse. Every move is also in the card's menu. */
  drag: ColumnDrag;
  /** The card that a drop would go below, null for the top, undefined when not over this column. */
  dropAfterId: string | null | undefined;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [showsAll, setShowsAll] = useState(false);
  const shown = status === "done" && !showsAll ? newestFinished(tasks) : tasks;

  // "Show all" is gone after it was pressed, so the first card takes over the keyboard focus.
  useEffect(() => {
    if (showsAll) list.current?.querySelector<HTMLElement>("button")?.focus();
  }, [showsAll]);
  const headingId = `column-${status}`;

  function targetAt(y: number): Move {
    const items = Array.from(list.current?.children ?? []) as HTMLElement[];
    const cards = items
      // Its own place does not count, or a card could be dropped below itself.
      .filter((item) => item.dataset.taskId !== drag.dragged?.id)
      .map((item) => {
        const { top, height } = item.getBoundingClientRect();
        return { id: item.dataset.taskId!, top, height };
      });
    return { status, afterId: dropAfter(cards, y) };
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-h-40 flex-col gap-2 rounded-lg bg-muted p-2"
      onDragOver={(event) => {
        // Files and text dragged in from elsewhere are not cards.
        if (!drag.dragged) return;
        event.preventDefault();
        drag.onOver(targetAt(event.clientY));
      }}
      onDragLeave={({ currentTarget, clientX, clientY }) => {
        // This also fires when the pointer moves onto a card inside the column. Browsers don't
        // reliably say where the pointer went, so compare its position instead.
        const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
        const isInside =
          clientX > left && clientX < right && clientY > top && clientY < bottom;
        if (!isInside) drag.onLeave();
      }}
      onDrop={(event) => {
        if (!drag.dragged) return;
        event.preventDefault();
        drag.onDrop(targetAt(event.clientY));
        // The card may be drawn anew in its new column before the browser sends "dragend", and
        // then nothing receives it. So the drag ends here too.
        drag.onEnd();
      }}
    >
      <h2 id={headingId} className="flex items-baseline gap-2 px-2 pt-1 text-lg font-extrabold">
        {label}
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {tasks.length}
          <span className="sr-only"> tasks</span>
        </span>
      </h2>
      {shown.length < tasks.length && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 pl-2 text-xs font-medium text-muted-foreground">
          Newest {shown.length} shown
          <Button variant="ghost" onClick={() => setShowsAll(true)}>
            Show all
          </Button>
        </div>
      )}
      {tasks.length === 0 ? (
        <p
          className={cn(
            "rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground",
            dropAfterId !== undefined && "border-primary",
          )}
        >
          {dropAfterId !== undefined ? "Drop here" : isFiltered ? "Nothing matches the filter" : "Nothing here"}
        </p>
      ) : (
        <ul ref={list} className="flex flex-col gap-2">
          {shown.map((task, index) => (
            <li
              key={task.id}
              data-task-id={task.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                // Firefox starts a drag only when there is data.
                event.dataTransfer.setData("text/plain", task.title);
                drag.onStart(task);
              }}
              onDragEnd={drag.onEnd}
              className={cn(
                "relative cursor-pointer",
                drag.dragged?.id === task.id && "opacity-50",
              )}
            >
              {index === 0 && dropAfterId === null && <DropLine className="-top-1.5" />}
              <TaskCard
                task={task}
                moves={neighbourMoves(shown, task.id)}
                actions={actions}
                timeZone={timeZone}
              />
              {dropAfterId === task.id && <DropLine className="-bottom-1.5" />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Drawn over the gap between cards, so nothing shifts while dragging. */
function DropLine({ className }: { className: string }) {
  return <div aria-hidden className={cn("absolute inset-x-0 h-1 rounded-sm bg-primary", className)} />;
}
