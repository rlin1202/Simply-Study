"use client";

import { CircleAlertIcon, LoaderCircleIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Tag, TaskDetails } from "@/db/queries/tasks";
import { actionError } from "@/lib/action-error";
import { dueToForm, formToDue } from "@/lib/tasks/deadline";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import type { TaskFormValues } from "@/lib/tasks/input";
import { readTime } from "@/lib/tasks/time-text";

import { createTaskAction, updateTaskAction, type ActionError } from "./actions";
import { ChecklistField, toDrafts, type ChecklistDraft } from "./checklist-field";
import { DueField } from "./due-field";
import { TagsField } from "./tags-field";

const PRIORITIES = [
  { value: "none", label: "None" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
] as const;

const NEW_TAG = "newTag";
const TIME = "time";

export function TaskForm({
  task,
  day = null,
  tags,
  timeZone,
  onDirty,
  onSaved,
  titleRef,
}: {
  task: TaskDetails | null;
  /** The due date that a new task starts with. */
  day?: string | null;
  tags: Tag[];
  timeZone: string;
  onDirty: (isDirty: boolean) => void;
  onSaved: (values: TaskFormValues) => void;
  titleRef?: React.Ref<HTMLInputElement>;
}) {
  const id = useId();
  const [title, setTitle] = useState(task?.title ?? "");
  const [descriptionMd, setDescriptionMd] = useState(task?.descriptionMd ?? "");
  const [priority, setPriority] = useState(task?.priority ?? "none");
  const [due, setDue] = useState(() => dueToForm(task ?? { dueDate: day, dueAt: null }, timeZone));
  const [tagIds, setTagIds] = useState(task?.tagIds ?? []);
  const [newTagName, setNewTagName] = useState("");
  const [checklist, setChecklist] = useState<ChecklistDraft[]>(() =>
    toDrafts(task?.checklist ?? []),
  );
  const [error, setError] = useState<ActionError | null>(null);
  const [isSaving, startSaving] = useTransition();
  useLeaveWarning(isSaving);
  const timeField = useRef<HTMLInputElement>(null);
  const submittedFrom = useRef<HTMLElement>(null);
  const [isAddingTag, startAddingTag] = useTransition();

  /** Wraps a state setter so that using it also marks the form as changed. */
  function edit<T>(set: (value: T) => void) {
    return (value: T) => {
      onDirty(true);
      set(value);
    };
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    // Saving now would leave out the tag that is still being created.
    if (isAddingTag) return;
    if (newTagName.trim() !== "") {
      setError({ ok: false, field: NEW_TAG, error: "Press “Add tag” to use this tag, or clear it." });
      return;
    }
    // Without this check, the task would be saved for the day only and the time would be lost.
    const typedTime = readTime(due.time);
    if ("error" in typedTime && typedTime.error) {
      setError({ ok: false, field: TIME, error: typedTime.error });
      timeField.current?.focus();
      return;
    }
    const values: TaskFormValues = {
      title,
      descriptionMd,
      priority,
      ...formToDue(due, task, timeZone),
      tagIds,
      // An empty row is one the student started and left, not a mistake to report.
      checklist: checklist
        .filter((item) => item.title.trim() !== "")
        .map(({ title, isCompleted }) => ({ title, isCompleted })),
    };
    setError(null);
    submittedFrom.current = document.activeElement as HTMLElement | null;
    startSaving(async () => {
      try {
        const result = task
          ? await updateTaskAction(task.id, values, task.version)
          : await createTaskAction(values);
        if (result.ok) {
          onSaved(values);
        } else {
          setError(result);
        }
      } catch (reason) {
        setError({
          ok: false,
          error: actionError(reason, "That didn't save. Check your connection and try again."),
        });
      }
    });
  }

  const titleError = error?.field === "title" ? error.error : null;
  const isTimeRefused = error?.field === TIME;
  const newTagError = error?.field === NEW_TAG ? error.error : null;

  useEffect(() => {
    // A disabled field cannot take focus, so wait until saving has ended.
    if (!error || isSaving) return;
    if (titleError) document.getElementById(`${id}-title`)?.focus();
    // Disabling the fields took the focus from the button, or from the field where Enter was pressed.
    else if (document.activeElement === document.body) submittedFrom.current?.focus();
  }, [error, titleError, isSaving, id]);

  return (
    // noValidate: the server's messages are shown instead of the browser's own popups.
    <form onSubmit={save} noValidate>
      {/* Disabled while saving, or edits made in that moment would be lost. */}
      <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-title`}>Title</Label>
          <Input
            ref={titleRef}
            id={`${id}-title`}
            value={title}
            onChange={(event) => edit(setTitle)(event.target.value)}
            required
            autoComplete="off"
            aria-invalid={titleError !== null}
            aria-describedby={titleError ? `${id}-title-error` : undefined}
          />
          {titleError && (
            <p id={`${id}-title-error`} className="text-sm text-status-danger">
              {titleError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-description`}>Description</Label>
          <Textarea
            id={`${id}-description`}
            value={descriptionMd}
            onChange={(event) => edit(setDescriptionMd)(event.target.value)}
            className="max-h-60"
            aria-describedby={`${id}-description-help`}
          />
          <p id={`${id}-description-help`} className="text-xs text-muted-foreground">
            You can use Markdown.
          </p>
        </div>

        <DueField
          value={due}
          timeZone={timeZone}
          isTimeRefused={isTimeRefused}
          disabled={isSaving}
          timeRef={timeField}
          onChange={edit(setDue)}
        />

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-priority`}>Priority</Label>
          <Select
            value={priority}
            onValueChange={(value) => edit(setPriority)(value as typeof priority)}
          >
            <SelectTrigger id={`${id}-priority`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <TagsField
          tags={tags}
          selected={tagIds}
          onChange={edit(setTagIds)}
          name={newTagName}
          onNameChange={edit(setNewTagName)}
          nameError={newTagError}
          isAdding={isAddingTag}
          startAdding={startAddingTag}
        />
        <ChecklistField items={checklist} onChange={edit(setChecklist)} />

        {error && !titleError && !isTimeRefused && !newTagError && (
          <Alert variant="destructive">
            <CircleAlertIcon aria-hidden />
            {error.error}
          </Alert>
        )}
        <DialogFooter>
          <Button type="submit" disabled={isAddingTag} aria-busy={isSaving}>
            {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            {task ? "Save" : "Add task"}
          </Button>
        </DialogFooter>
      </fieldset>
    </form>
  );
}
