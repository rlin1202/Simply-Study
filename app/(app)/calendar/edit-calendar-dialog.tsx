"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/form-dialog";
import { Badge } from "@/components/ui/badge";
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
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import { actionError } from "@/lib/action-error";
import { changedFields } from "@/lib/changed-fields";
import { useIsOpen } from "@/lib/hooks/use-is-open";
import { MAX_CALENDAR_NAME_LENGTH } from "@/lib/ics/limits";
import { CALENDAR_COLORS, TAG_COLOR_NAMES, toTagColor } from "@/lib/tasks/tag-colors";

import { editCalendarAction } from "./actions";
import { UNREACHABLE } from "./day-agenda";

export function EditCalendarDialog({
  calendar,
  onClose,
  returnFocus,
}: {
  calendar: UploadedCalendar;
  onClose: () => void;
  /** Called after closing. */
  returnFocus: () => void;
}) {
  const id = useId();
  // Kept as it was when the dialog opened, also if the list behind it loads again.
  const [opened] = useState({ name: calendar.name, colorToken: toTagColor(calendar.colorToken) as string });
  const [name, setName] = useState(opened.name);
  const [color, setColor] = useState(opened.colorToken);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();
  const isOpen = useIsOpen();

  function refuse(problem: string) {
    if (isOpen()) setError(problem);
    // The dialog was closed, so the message goes where it can be seen.
    else toast.error(`Not saved: ${name.trim() || "your calendar"}. ${problem}`);
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    setError(null);
    startSaving(async () => {
      try {
        const result = await editCalendarAction(calendar.id, changedFields(opened, { name, colorToken: color }));
        if (result.ok) {
          toast.success("Calendar saved");
          if (isOpen()) onClose();
          return;
        }
        refuse(result.error);
      } catch (reason) {
        refuse(actionError(reason, UNREACHABLE));
      }
      document.getElementById(`${id}-name`)?.focus();
    });
  }

  return (
    <FormDialog
      title="Edit calendar"
      description="All its events show the change. A newer file keeps this name and color."
      isDirty={name !== opened.name || color !== opened.colorToken}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <form noValidate onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            // What is typed now would be lost when the dialog closes. Disabled would lose the focus.
            readOnly={isSaving}
            maxLength={MAX_CALENDAR_NAME_LENGTH}
            autoComplete="off"
            aria-invalid={error !== null}
            aria-describedby={error ? `${id}-error` : undefined}
          />
          {error && (
            <p id={`${id}-error`} role="alert" className="text-sm text-status-danger">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-color`}>Color</Label>
          <Select value={color} onValueChange={setColor} disabled={isSaving}>
            <SelectTrigger id={`${id}-color`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CALENDAR_COLORS.map((token) => (
                <SelectItem key={token} value={token}>
                  <Badge variant={token}>{TAG_COLOR_NAMES[token]}</Badge>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" aria-busy={isSaving}>
            {isSaving && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </form>
    </FormDialog>
  );
}
