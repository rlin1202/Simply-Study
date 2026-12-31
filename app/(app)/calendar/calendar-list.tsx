"use client";

import { PencilIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { UploadedCalendar } from "@/db/queries/calendar-import";
import { actionError } from "@/lib/action-error";
import { toTagColor } from "@/lib/tasks/tag-colors";

import type { ActionResult } from "../tasks/actions";
import { deleteCalendarAction, setCalendarVisibleAction } from "./actions";
import { UNREACHABLE } from "./day-agenda";
import { EditCalendarDialog } from "./edit-calendar-dialog";
import { DeleteButton } from "@/components/delete-button";

type Change = { type: "show"; id: string; isVisible: boolean } | { type: "delete"; id: string };

const applyChange = (calendars: UploadedCalendar[], change: Change): UploadedCalendar[] =>
  change.type === "delete"
    ? calendars.filter(({ id }) => id !== change.id)
    : calendars.map((calendar) =>
        calendar.id === change.id ? { ...calendar, isVisible: change.isVisible } : calendar,
      );

/** The uploaded calendars, to show, hide, edit or delete. */
export function CalendarList({
  calendars: savedCalendars,
  onError,
}: {
  calendars: UploadedCalendar[];
  onError: (message: string | null) => void;
}) {
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const hasDeleted = useRef(false);
  const [editing, setEditing] = useState<UploadedCalendar | null>(null);
  // Next.js hides a page instead of unmounting it, so Back would otherwise leave this open.
  useLayoutEffect(() => () => setEditing(null), []);
  // Shows a change at once. When the action ends, React drops this copy and uses the saved list,
  // so a change that the server refused goes back by itself.
  const [calendars, showChange] = useOptimistic(savedCalendars, applyChange);
  const [, startTransition] = useTransition();

  // The button that was pressed goes away with its calendar, and keyboard focus with it.
  useEffect(() => {
    if (!hasDeleted.current) return;
    hasDeleted.current = false;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [savedCalendars]);

  function run(change: Change, action: () => Promise<ActionResult>, success?: string) {
    onError(null);
    startTransition(async () => {
      showChange(change);
      try {
        const result = await action();
        if (!result.ok) onError(result.error);
        else if (success) toast.success(success);
      } catch (reason) {
        onError(actionError(reason, UNREACHABLE));
      }
    });
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="flex w-full min-w-0 flex-col gap-2 rounded-lg bg-muted p-2">
      <h2 id={`${id}-heading`} ref={heading} tabIndex={-1} className="px-2 pt-1 text-lg font-extrabold">
        Imported calendars
      </h2>
      {calendars.length === 0 ? (
        <p className="px-2 pb-2 text-sm text-muted-foreground">
          None yet. Import an .ics file to see its events next to your tasks.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card px-3">
          {calendars.map((calendar) => (
            <li key={calendar.id} className="flex items-center gap-3 py-1.5">
              <Checkbox
                id={`${id}-${calendar.id}`}
                aria-label={`Show ${calendar.name}`}
                checked={calendar.isVisible}
                onCheckedChange={(checked) => {
                  const isVisible = checked === true;
                  run({ type: "show", id: calendar.id, isVisible }, () =>
                    setCalendarVisibleAction(calendar.id, isVisible),
                  );
                }}
              />
              <Label htmlFor={`${id}-${calendar.id}`} className="min-w-0 flex-1">
                <Badge variant={toTagColor(calendar.colorToken)}>
                  <span dir="auto" className="truncate">{calendar.name}</span>
                </Badge>
              </Label>
              <Button
                id={`${id}-edit-${calendar.id}`}
                variant="ghost"
                size="icon"
                aria-label={`Edit ${calendar.name}`}
                className="-mr-3"
                onClick={() => setEditing(calendar)}
              >
                <PencilIcon aria-hidden />
              </Button>
              <DeleteButton
                className=""
                name={calendar.name}
                question="Delete this calendar?"
                explanation={`“${calendar.name}” and all its events will be deleted. Tasks you made from them stay. This can't be undone.`}
                disabled={false}
                onConfirm={() => {
                  hasDeleted.current = true;
                  run({ type: "delete", id: calendar.id }, () => deleteCalendarAction(calendar.id), "Calendar deleted");
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <EditCalendarDialog
          calendar={editing}
          onClose={() => setEditing(null)}
          // The list is sorted by name, so the row can be in another place now.
          returnFocus={() => document.getElementById(`${id}-edit-${editing.id}`)?.focus()}
        />
      )}
    </section>
  );
}
