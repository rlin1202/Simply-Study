"use client";

import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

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
import { actionError } from "@/lib/action-error";

import { loadTaskAction, type ActionResult } from "./actions";
import { TaskForm } from "./task-form";

/** Creates a task when `taskId` is null, and otherwise loads that task and edits it. */
export function TaskDialog({
  taskId,
  tags,
  timeZone,
  onClose,
  onCreated,
  returnFocus,
}: {
  taskId: string | null;
  tags: Tag[];
  timeZone: string;
  onClose: () => void;
  onCreated: () => void;
  /** Called after closing. */
  returnFocus: () => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const lastFocused = useRef<Element | null>(null);
  const formProps = { tags, timeZone, onDirty: setIsDirty, onSaved: onClose };

  return (
    <>
      <Dialog
        open
        onOpenChange={() => {
          if (!isDirty) return onClose();
          lastFocused.current = document.activeElement;
          setIsConfirming(true);
        }}
      >
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogHeader>
            <DialogTitle>{taskId === null ? "New task" : "Edit task"}</DialogTitle>
            <DialogDescription>Only the title is required.</DialogDescription>
          </DialogHeader>
          {taskId === null ? (
            <TaskForm
              task={null}
              {...formProps}
              onSaved={() => {
                onCreated();
                onClose();
              }}
            />
          ) : (
            <EditForm taskId={taskId} {...formProps} />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={isConfirming} onOpenChange={setIsConfirming}>
        <AlertDialogContent
          onCloseAutoFocus={() => {
            // Gone after "Discard", and then the dialog above returns focus.
            if (lastFocused.current instanceof HTMLElement) lastFocused.current.focus();
          }}
        >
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

/** When the dialog opened, only its Close button was there, so it has the focus. */
const focusTitle = (input: HTMLInputElement | null) => input?.focus();

function EditForm({
  taskId,
  ...formProps
}: { taskId: string } & Omit<React.ComponentProps<typeof TaskForm>, "task">) {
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

  if (result === null) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="sr-only">
          Loading the task
        </p>
        <Skeleton className="h-9 touch:h-11" />
        <Skeleton className="h-20" />
        <Skeleton className="h-9 touch:h-11" />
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
  return <TaskForm task={result.data} titleRef={focusTitle} {...formProps} />;
}
