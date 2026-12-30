"use client";

import { useState } from "react";

import { FormDialog } from "@/components/form-dialog";
import type { Reminder } from "@/db/queries/own-reminders";

import { ReminderForm } from "./reminder-form";

/** Adds a reminder when `reminder` is null, and otherwise edits it. */
export function ReminderDialog({
  reminder,
  timeZone,
  onClose,
  returnFocus,
}: {
  reminder: Reminder | null;
  timeZone: string;
  /** Also called after saving. */
  onClose: () => void;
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
        timeZone={timeZone}
        onDirty={() => setIsDirty(true)}
        onSaved={onClose}
      />
    </FormDialog>
  );
}
