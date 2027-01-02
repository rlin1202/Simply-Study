"use client";

import { CircleAlertIcon, LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { actionError } from "@/lib/action-error";
import {
  lengthLabel,
  PLAN_LENGTHS,
  planFor,
  type Plan,
  type PlannedWork,
} from "@/lib/calendar/planned";
import { useLeaveWarning } from "@/lib/hooks/use-leave-warning";
import { partsToText, readTime, toParts } from "@/lib/tasks/time-text";

import type { ActionError, ActionResult } from "./actions";
import { DayField } from "./day-field";
import { deletePlanAction, savePlanAction } from "./plan-actions";
import { TimeField } from "./time-field";

/** What to plan time for. `planned` is null for a new one. */
export type PlanTarget = { taskId: string; title: string; planned: PlannedWork | null };

/** Sets time aside for a task, or changes or removes it. */
export function PlanDialog({
  target: { taskId, title, planned },
  day,
  timeZone,
  onClose,
  onSaved,
  returnFocus,
}: {
  target: PlanTarget;
  /** The day for a new one. */
  day: string;
  timeZone: string;
  onClose: () => void;
  /** Called instead of `onClose`, with the day it is on now, or null if it was removed. */
  onSaved: (day: string | null) => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
}) {
  const id = useId();
  const [isDirty, setIsDirty] = useState(false);
  const [plan, setPlan] = useState(() => {
    const first = planFor(planned, day, new Date(), timeZone);
    return { ...first, time: partsToText(toParts(first.time)) };
  });
  const [error, setError] = useState<ActionError | null>(null);
  const [isSaving, startSaving] = useTransition();
  const timeInput = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pressed = useRef<HTMLElement>(null);
  useLeaveWarning(isSaving);

  useEffect(() => {
    // Disabling the fields took the focus from the button, and a disabled one can't get it back.
    if (!error || isSaving) return;
    if (error.field === "time") timeInput.current?.focus();
    else if (document.activeElement === document.body) pressed.current?.focus();
  }, [error, isSaving]);

  function change(part: Partial<Plan>) {
    setIsDirty(true);
    setError(null);
    setPlan({ ...plan, ...part });
  }

  function run(action: () => Promise<ActionResult>, onDone: () => void) {
    setError(null);
    pressed.current = document.activeElement as HTMLElement | null;
    startSaving(async () => {
      let result: ActionResult;
      try {
        result = await action();
      } catch (reason) {
        const message = "That didn't save. Check your connection and try again.";
        result = { ok: false, error: actionError(reason, message) };
      }
      if (result.ok) onDone();
      else if (form.current) setError(result);
      // The student left the page, so the message goes where it can be seen.
      else toast.error(`Not saved: planned time for “${title}”. ${result.error}`);
    });
  }

  function save(submit: React.FormEvent) {
    submit.preventDefault();
    const typed = readTime(plan.time);
    if (!("time" in typed)) {
      setError({ ok: false, error: typed.error ?? "Enter a time.", field: "time" });
      return;
    }
    run(
      () => savePlanAction(planned ? { plannedId: planned.id } : { taskId }, { ...plan, time: typed.time }),
      () => {
        toast.success(planned ? "Planned time changed" : "Time planned");
        if (form.current) onSaved(plan.day);
      },
    );
  }

  return (
    <FormDialog
      title={planned ? "Change planned time" : "Plan time"}
      description={`To work on “${title}”. The deadline stays as it is.`}
      isDirty={isDirty}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {/* noValidate: the messages here are shown instead of the browser's own popups. */}
      <form ref={form} onSubmit={save} noValidate>
        {/* Disabled while saving, or edits made in that moment would be lost. */}
        <fieldset disabled={isSaving} className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <DayField
              label="Day"
              day={plan.day}
              timeZone={timeZone}
              // It always has a day, so clicking the chosen one again only closes the month.
              onChange={(chosen) => chosen !== null && change({ day: chosen })}
            />
            <TimeField
              label="Start time"
              buttonLabel="Choose the start time"
              text={plan.time}
              error={error?.field === "time" ? error.error : null}
              disabled={isSaving}
              inputRef={timeInput}
              onChange={(time) => change({ time })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-length`}>How long</Label>
            <Select
              value={String(plan.minutes)}
              disabled={isSaving}
              onValueChange={(minutes) => change({ minutes: Number(minutes) as Plan["minutes"] })}
            >
              <SelectTrigger id={`${id}-length`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLAN_LENGTHS.map((minutes) => (
                  <SelectItem key={minutes} value={String(minutes)}>
                    {lengthLabel(minutes)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {error && error.field !== "time" && (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden />
              {error.error}
            </Alert>
          )}
          <DialogFooter>
            {planned && (
              <Button
                type="button"
                variant="outline"
                className="sm:mr-auto"
                onClick={() =>
                  run(
                    () => deletePlanAction(planned.id),
                    () => {
                      toast.success("Planned time removed");
                      if (form.current) onSaved(null);
                    },
                  )
                }
              >
                <Trash2Icon aria-hidden />
                Remove
              </Button>
            )}
            <Button type="submit" aria-busy={isSaving}>
              {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
              {planned ? "Save" : "Plan time"}
            </Button>
          </DialogFooter>
        </fieldset>
      </form>
    </FormDialog>
  );
}
