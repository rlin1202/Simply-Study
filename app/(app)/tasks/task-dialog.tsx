"use client";

import { CircleAlertIcon } from "lucide-react";
import { useState } from "react";

import { FormDialog, FormSkeleton } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import type { Tag } from "@/db/queries/tasks";
import type { TaskFormValues } from "@/lib/tasks/input";

import { TaskForm } from "./task-form";
import { useTaskDetails } from "./use-task-details";

/** Creates a task when `taskId` is null, and otherwise loads that task and edits it. */
export function TaskDialog({
  taskId,
  day,
  tags,
  timeZone,
  onClose,
  onSaved,
  returnFocus,
}: {
  taskId: string | null;
  /** The due date that a new task starts with. */
  day?: string;
  tags: Tag[];
  timeZone: string;
  onClose: () => void;
  /** Called before closing. */
  onSaved: (values: TaskFormValues) => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const formProps = {
    tags,
    timeZone,
    onDirty: setIsDirty,
    onSaved: (values: TaskFormValues) => {
      onSaved(values);
      onClose();
    },
  };

  return (
    <FormDialog
      title={taskId === null ? "New task" : "Edit task"}
      description="Only the title is required."
      isDirty={isDirty}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {taskId === null ? (
        <TaskForm task={null} day={day} {...formProps} />
      ) : (
        <EditForm taskId={taskId} {...formProps} />
      )}
    </FormDialog>
  );
}

/** When the dialog opened, only its Close button was there, so it has the focus. */
const focusTitle = (input: HTMLInputElement | null) => input?.focus();

function EditForm({
  taskId,
  ...formProps
}: { taskId: string } & Omit<React.ComponentProps<typeof TaskForm>, "task">) {
  const result = useTaskDetails(taskId);
  if (result === null) return <FormSkeleton label="Loading the task" />;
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
