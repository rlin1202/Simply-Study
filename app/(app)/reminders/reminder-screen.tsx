"use client";

import { BellIcon, LoaderCircleIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { EmptyState } from "@/components/empty-state";
import { FormDialog } from "@/components/form-dialog";
import { AppPage } from "@/components/shell/app-page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Panel } from "@/components/ui/panel";
import type { Reminder } from "@/db/queries/own-reminders";
import { focusFirst } from "@/lib/focus-first";
import { useFocusFallback } from "@/lib/hooks/use-focus-fallback";
import { useNow } from "@/lib/hooks/use-now";
import { dueAt, nextAt } from "@/lib/reminders/display";
import { useShareReminders, type LoadedReminders } from "@/lib/reminders/latest";

import { deleteReminderAction } from "./actions";
import { ReminderForm } from "./reminder-form";
import { ReminderText } from "./reminder-text";
import { problemOf, useFinish } from "./use-finish";

/** Which form is open: for a new reminder, or for the one it has. */
type Opened = { reminder: Reminder | null };

export function ReminderScreen({
  loaded,
  today,
  timeZone,
}: {
  loaded: LoadedReminders;
  today: string;
  timeZone: string;
}) {
  const id = useId();
  const now = useNow();
  const { reminders } = loaded;
  useShareReminders(loaded);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const openedFrom = useRef<HTMLElement | null>(null);
  const { error, setError, savingId, finish } = useFinish();
  const [isDeleting, startDeleting] = useTransition();
  // Next.js keeps a page that you leave, so an open form or an old error would still be there.
  useLayoutEffect(
    () => () => {
      setOpened(null);
      setError(null);
    },
    [setError],
  );

  const rows = reminders.map((reminder) => ({ reminder, due: dueAt(reminder, now) }));
  const due = rows.filter((row) => row.due);
  const coming = rows.filter((row) => !row.due && nextAt(row.reminder, now));
  const finished = rows.filter((row) => !row.due && !nextAt(row.reminder, now));
  // Done and Delete take their button away, and the keyboard focus with it.
  const newButton = `${id}-new`;
  const firstDone = due.length > 0 ? `${id}-done-${due[0].reminder.id}` : newButton;
  useFocusFallback(reminders.length * 1_000 + due.length, firstDone, newButton);

  function open(reminder: Reminder | null) {
    openedFrom.current = document.activeElement as HTMLElement | null;
    setIsDirty(false);
    setOpened({ reminder });
  }

  function remove({ id }: Reminder) {
    setError(null);
    startDeleting(async () => {
      const problem = await problemOf(() => deleteReminderAction(id));
      if (problem) setError(problem);
      else toast.success("Reminder deleted");
    });
  }

  const list = (key: string, title: string, list: typeof rows) =>
    list.length > 0 && (
      <Panel role="region" aria-labelledby={`${id}-${key}`}>
        <h2 id={`${id}-${key}`} className="px-2 text-lg font-extrabold">
          {title}
        </h2>
        <Card className="gap-0 p-0">
          <ul className="divide-y divide-border">
            {list.map(({ reminder, due }) => (
              // The buttons go under the text where a row is too narrow for both.
              <li key={reminder.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="flex min-w-0 grow basis-52">
                  <ReminderText {...{ reminder, due, now, today, timeZone }} />
                </span>
                <span className="ml-auto flex gap-2">
                  {due && (
                    <Button
                      id={`${id}-done-${reminder.id}`}
                      variant="outline"
                      aria-label={`Done: ${reminder.title}`}
                      aria-busy={savingId === reminder.id}
                      onClick={(event) => {
                        // The second click of a double click could land on the next reminder.
                        if (event.detail <= 1) finish(reminder, due, `${id}-done-${reminder.id}`);
                      }}
                    >
                      {savingId === reminder.id && (
                        <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
                      )}
                      Done
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${reminder.title}`}
                    onClick={() => open(reminder)}
                  >
                    <PencilIcon aria-hidden />
                  </Button>
                  <DeleteButton
                    name={reminder.title}
                    question="Delete this reminder?"
                    explanation={`“${reminder.title}” won't remind you anymore. This can't be undone.`}
                    disabled={isDeleting}
                    className=""
                    onConfirm={() => remove(reminder)}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </Panel>
    );

  return (
    <AppPage
      title="Reminders"
      action={
        <Button id={newButton} onClick={() => open(null)}>
          <PlusIcon aria-hidden />
          {/* On the narrowest phones the title needs the room. */}
          <span>
            New<span className="max-[359px]:sr-only"> reminder</span>
          </span>
        </Button>
      }
    >
      <div className="flex w-full max-w-3xl flex-col gap-6">
        <FormError>{error}</FormError>
        {reminders.length === 0 && (
          <EmptyState
            icon={BellIcon}
            heading="No reminders yet"
            guidance="Add one for anything you don't want to forget, once or again and again."
          />
        )}
        {list("due", "Due now", due)}
        {list("coming", "Coming up", coming)}
        {list("finished", "Finished", finished)}
      </div>
      {opened && (
        <FormDialog
          title={opened.reminder ? "Edit reminder" : "New reminder"}
          description="It shows up in the app at the time you choose."
          isDirty={isDirty}
          onClose={() => setOpened(null)}
          returnFocus={(event) => {
            event.preventDefault();
            if (openedFrom.current?.isConnected) openedFrom.current.focus();
            else focusFirst(newButton);
          }}
        >
          <ReminderForm
            reminder={opened.reminder}
            timeZone={timeZone}
            onDirty={() => setIsDirty(true)}
            onSaved={() => setOpened(null)}
          />
        </FormDialog>
      )}
    </AppPage>
  );
}
