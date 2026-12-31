"use client";

import { cn } from "cn";
import { ArchiveIcon, ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { AppPage } from "@/components/shell/app-page";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ArchivedTask } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { focusFirst } from "@/lib/focus-first";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { COLUMNS } from "@/lib/tasks/board";

import { deleteTaskAction, unarchiveTaskAction, type ActionResult } from "../actions";
import { DeleteDialog } from "../delete-dialog";

const BACK_ID = "back-to-tasks";
const deleteButtonId = (taskId: string) => `delete-${taskId}`;

export function ArchivedList({ tasks: savedTasks }: { tasks: ArchivedTask[] }) {
  const [tasks, hide] = useOptimistic(savedTasks, (list, id: string) =>
    list.filter((task) => task.id !== id),
  );
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ArchivedTask | null>(null);
  const dialogOpener = useRef(BACK_ID);

  // The button that was just used disappears with its row.
  useFocusFallback(tasks.length, BACK_ID);

  function run(task: ArchivedTask, action: () => Promise<ActionResult>, message: string) {
    setError(null);
    startTransition(async () => {
      hide(task.id);
      try {
        const result = await action();
        if (result.ok) toast.success(message);
        else setError(result.error);
      } catch (reason) {
        setError(actionError(reason, "That didn't save. Check your connection and try again."));
      }
    });
  }

  return (
    <AppPage title="Archived tasks">
      <Link
        id={BACK_ID}
        href="/tasks"
        className={cn(buttonVariants({ variant: "ghost" }), "mb-3 self-start")}
      >
        <ArrowLeftIcon aria-hidden />
        Back to tasks
      </Link>
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      {tasks.length === 0 ? (
        <EmptyState
          icon={ArchiveIcon}
          heading="No archived tasks"
          guidance="Archive a finished task from its menu to clear it off the board."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {tasks.map((task) => (
            <li
              key={task.id}
              className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-4 text-card-foreground"
            >
              <div className="min-w-40 flex-1 max-sm:basis-full">
                <h2 dir="auto" className="text-base font-bold break-words">{task.title}</h2>
                <p className="text-xs font-medium text-muted-foreground">
                  From {COLUMNS.find(({ status }) => status === task.status)?.label}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  aria-label={`Restore ${task.title}`}
                  onClick={() => run(task, () => unarchiveTaskAction(task.id), "Task restored")}
                >
                  Restore
                </Button>
                <Button
                  id={deleteButtonId(task.id)}
                  variant="ghost"
                  aria-label={`Delete ${task.title}`}
                  onClick={() => {
                    dialogOpener.current = deleteButtonId(task.id);
                    setDeleting(task);
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <DeleteDialog
        task={deleting}
        onCancel={() => setDeleting(null)}
        onConfirm={(task) => {
          setDeleting(null);
          run(task, () => deleteTaskAction(task.id), "Task deleted");
        }}
        returnFocus={() => focusFirst(dialogOpener.current, BACK_ID)}
      />
    </AppPage>
  );
}
