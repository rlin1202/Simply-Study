"use client";

import { CircleAlertIcon, PlusIcon, SquareKanbanIcon } from "lucide-react";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BoardTask, Tag, TaskStatus } from "@/db/queries/tasks";
import { applyChange, COLUMNS, neighbourMoves, type BoardChange } from "@/lib/tasks/board";
import type { Move } from "@/lib/tasks/input";

import {
  archiveTaskAction,
  deleteTaskAction,
  moveTaskAction,
  unarchiveTaskAction,
  type ActionResult,
} from "./actions";
import { cardMenuId, TaskCard, type CardActions } from "./task-card";
import { TaskDialog } from "./task-dialog";

const UNREACHABLE = "That didn't save. Check your connection and try again.";

export function Board({ tasks: savedTasks, tags }: { tasks: BoardTask[]; tags: Tag[] }) {
  // Shows a change at once. When the action ends, React drops this copy and uses `savedTasks`,
  // so a move that the server refused goes back by itself.
  const [tasks, showChange] = useOptimistic(savedTasks, applyChange);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [dialog, setDialog] = useState<{ taskId: string | null } | null>(null);
  const [deleting, setDeleting] = useState<BoardTask | null>(null);
  const [openColumn, setOpenColumn] = useState<TaskStatus>("todo");
  const lastMove = useRef<{ taskId: string; hasFocused: boolean } | null>(null);

  const columnTasks = (status: TaskStatus) => tasks.filter((task) => task.status === status);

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
    const menu = document.getElementById(cardMenuId(move.taskId));
    // On phones the card is now under a tab that is not open, so stay on the current tab.
    const isShown = menu?.offsetParent != null;
    (isShown ? menu : document.getElementById(tabId(openColumn)))?.focus();
  }, [tasks, openColumn]);

  function run(change: BoardChange, action: () => Promise<ActionResult>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      showChange(change);
      try {
        const result = await action();
        if (result.ok) onDone?.();
        else setError(result.error);
      } catch {
        setError(UNREACHABLE);
      }
    });
  }

  function move(task: BoardTask, to: Move) {
    lastMove.current = { taskId: task.id, hasFocused: false };
    const column = applyChange(tasks, { type: "move", id: task.id, to }).filter(
      ({ status }) => status === to.status,
    );
    const place = column.findIndex(({ id }) => id === task.id) + 1;
    const label = COLUMNS.find(({ status }) => status === to.status)?.label;
    setAnnouncement(`${task.title} moved to ${label}, ${place} of ${column.length}`);
    run({ type: "move", id: task.id, to }, () => moveTaskAction(task.id, to), () => {
      lastMove.current = null;
    });
  }

  const actions: CardActions = {
    onEdit: (task) => setDialog({ taskId: task.id }),
    onMove: move,
    onMoveToColumn: (task, status) =>
      move(task, { status, afterId: columnTasks(status).at(-1)?.id ?? null }),
    onArchive: (task) =>
      run({ type: "remove", id: task.id }, () => archiveTaskAction(task.id), () =>
        toast.success("Task archived", {
          action: { label: "Undo", onClick: () => undoArchive(task) },
        }),
      ),
    onDelete: setDeleting,
  };

  function undoArchive(task: BoardTask) {
    startTransition(async () => {
      try {
        const result = await unarchiveTaskAction(task.id);
        if (!result.ok) setError(result.error);
      } catch {
        setError(UNREACHABLE);
      }
    });
  }

  const newTaskButton = (
    <Button onClick={() => setDialog({ taskId: null })}>
      <PlusIcon aria-hidden />
      New task
    </Button>
  );

  return (
    <AppPage title="Tasks" action={tasks.length > 0 && newTaskButton}>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      {tasks.length === 0 ? (
        <EmptyState
          icon={SquareKanbanIcon}
          heading="No tasks yet"
          guidance="Add your first task, then move it across the board as you work."
          action={newTaskButton}
        />
      ) : (
        <Tabs value={openColumn} onValueChange={(value) => setOpenColumn(value as TaskStatus)}>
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
                  id={`column-${status}`}
                  label={label}
                  tasks={columnTasks(status)}
                  actions={actions}
                />
              </TabsContent>
            ))}
          </div>
        </Tabs>
      )}
      {dialog && (
        <TaskDialog
          key={dialog.taskId ?? "new"}
          taskId={dialog.taskId}
          tags={tags}
          onClose={() => setDialog(null)}
        />
      )}
      <DeleteDialog
        task={deleting}
        onCancel={() => setDeleting(null)}
        onConfirm={(task) => {
          setDeleting(null);
          run({ type: "remove", id: task.id }, () => deleteTaskAction(task.id), () =>
            toast.success("Task deleted"),
          );
        }}
      />
    </AppPage>
  );
}

const tabId = (status: TaskStatus) => `tab-${status}`;

function Column({
  id,
  label,
  tasks,
  actions,
}: {
  id: string;
  label: string;
  tasks: BoardTask[];
  actions: CardActions;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="flex items-baseline gap-2 text-lg font-semibold">
        {label}
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {tasks.length}
          <span className="sr-only"> tasks</span>
        </span>
      </h2>
      {tasks.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Nothing here
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {tasks.map((task) => (
            <li key={task.id}>
              <TaskCard task={task} moves={neighbourMoves(tasks, task.id)} actions={actions} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DeleteDialog({
  task,
  onCancel,
  onConfirm,
}: {
  task: BoardTask | null;
  onCancel: () => void;
  onConfirm: (task: BoardTask) => void;
}) {
  return (
    <AlertDialog open={task !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this task?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            “{task?.title}” and its checklist will be deleted. This can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={() => task && onConfirm(task)}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
