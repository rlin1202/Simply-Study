"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";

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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { Tag, TaskDetails } from "@/db/queries/tasks";

import { loadTaskAction, type ActionResult } from "./actions";
import { TaskForm } from "./task-form";

/** Creates a task when `taskId` is null, and otherwise loads that task and edits it. */
export function TaskDialog({
  taskId,
  tags,
  onClose,
}: {
  taskId: string | null;
  tags: Tag[];
  onClose: () => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  return (
    <>
      <Dialog
        open
        onOpenChange={() => {
          if (isDirty) setIsConfirming(true);
          else onClose();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{taskId === null ? "New task" : "Edit task"}</DialogTitle>
            <DialogDescription>Only the title is required.</DialogDescription>
          </DialogHeader>
          {taskId === null ? (
            <TaskForm task={null} tags={tags} onDirty={setIsDirty} onSaved={onClose} />
          ) : (
            <EditForm taskId={taskId} tags={tags} onDirty={setIsDirty} onSaved={onClose} />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard your changes?</AlertDialogTitle>
            <AlertDialogDescription>What you typed has not been saved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={onClose}>Discard</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function EditForm({
  taskId,
  ...formProps
}: { taskId: string } & Omit<React.ComponentProps<typeof TaskForm>, "task">) {
  const [result, setResult] = useState<ActionResult<TaskDetails> | null>(null);

  useEffect(() => {
    // Ignores the answer if the dialog was closed before it arrived.
    let isCurrent = true;
    loadTaskAction(taskId)
      .catch(() => ({
        ok: false as const,
        error: "This task couldn't load. Check your connection, then open it again.",
      }))
      .then((loaded) => {
        if (isCurrent) setResult(loaded);
      });
    return () => {
      isCurrent = false;
    };
  }, [taskId]);

  if (result === null) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="sr-only">
          Loading the task
        </p>
        <Skeleton className="h-9 max-md:h-11" />
        <Skeleton className="h-20" />
        <Skeleton className="h-9 max-md:h-11" />
      </div>
    );
  }
  if (!result.ok) {
    return (
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden />
        {result.error}
      </Alert>
    );
  }
  return <TaskForm task={result.data} {...formProps} />;
}
