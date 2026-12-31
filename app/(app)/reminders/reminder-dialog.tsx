"use client";

import { useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import type { Reminder } from "@/db/queries/own-reminders";

import { ReminderForm } from "./reminder-form";

/** Adds a reminder when `reminder` is null, and otherwise edits it. */
export function ReminderDialog({
  reminder,
  day,
  timeZone,
  onClose,
  onSaved = onClose,
  returnFocus,
}: {
  reminder: Reminder | null;
  /** The day that a new one starts with. Today if it is left out. */
  day?: string;
  timeZone: string;
  /** Also called after saving if there is no `onSaved`. */
  onClose: () => void;
  onSaved?: (day: string) => void;
  /** Called after closing. */
  returnFocus: (event: Event) => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  return (
    <FormDialog
      title={reminder ? "Edit reminder" : "New reminder"}
      description="It shows up in the app and in your calendar."
      isDirty={isDirty}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <ReminderForm
        reminder={reminder}
        day={day}
        timeZone={timeZone}
        onDirty={() => setIsDirty(true)}
        onSaved={onSaved}
      />
    </FormDialog>
  );
}
