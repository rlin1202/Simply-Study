"use client";

import {
  CalendarMinusIcon,
  CalendarPlusIcon,
  CircleAlertIcon,
  LoaderCircleIcon,
  PencilIcon,
  RepeatIcon,
  Trash2Icon,
} from "lucide-react";
import { memo, useCallback, useId, useState, useTransition } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actionError, isAppUpdated } from "@/lib/action-error";
import type { PreviewRow, UploadPreview } from "@/lib/calendar/upload-preview";
import { MAX_CALENDAR_NAME_LENGTH } from "@/lib/ics/limits";

import { importUploadAction } from "./actions";
import type { UploadTarget } from "./upload-form";

const KINDS: Record<PreviewRow["kind"], { label: string; icon: typeof PencilIcon; variant: BadgeVariant }> = {
  new: { label: "New", icon: CalendarPlusIcon, variant: "success" },
  changed: { label: "Changed", icon: PencilIcon, variant: "info" },
  removed: { label: "Removed from the file", icon: CalendarMinusIcon, variant: "warning" },
  deleted: { label: "You deleted this", icon: Trash2Icon, variant: "neutral" },
};

/** Step 2. Everything starts ticked, except what the user deleted before. */
export function UploadChecklist({
  target,
  preview: { name: suggestedName, rows, problems, hasUncertainLetters },
  newId,
  onSaving,
  onNoAnswer,
  onImported,
  onClose,
}: {
  target: UploadTarget;
  preview: UploadPreview;
  /** The id for a new calendar. It stays the same for every try, so none can add a second one. */
  newId: string;
  onSaving: (isSaving: boolean) => void;
  /** Tells whether the last try is without an answer, so the events may be saved. */
  onNoAnswer: (hasNoAnswer: boolean) => void;
  onImported: (wasSavedBefore: boolean) => void;
  onClose: () => void;
}) {
  const id = useId();
  const isUpdate = target.calendarId !== null;
  const updates = rows.filter((row) => row.kind !== "deleted");
  const deleted = rows.filter((row) => row.kind === "deleted");

  const [name, setName] = useState(suggestedName);
  const [update, setUpdate] = useState<ReadonlySet<string>>(() => new Set(updates.map(uidOf)));
  const [restore, setRestore] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const count = update.size + restore.size;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    const form = new FormData();
    form.set("file", target.file);
    form.set("calendarId", target.calendarId ?? "");
    form.set("newId", newId);
    form.set("name", name);
    form.set("update", JSON.stringify([...update]));
    form.set("restore", JSON.stringify([...restore]));
    setError(null);
    onSaving(true);
    startTransition(async () => {
      try {
        const result = await importUploadAction(form);
        onNoAnswer(false);
        if (result.ok) onImported(result.data === "saved before");
        else setError(result.error);
      } catch (reason) {
        // The server can have saved them before the connection was lost.
        onNoAnswer(!isAppUpdated(reason));
        setError(
          actionError(
            reason,
            "We didn't get an answer, so the events may already be saved. Check your connection and try again. Nothing is added twice.",
          ),
        );
      }
      onSaving(false);
    });
  }

  if (rows.length === 0) {
    return (
      <>
        <p role="status">This calendar already matches the file. There is nothing to import.</p>
        <Problems problems={problems} />
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </>
    );
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          {error}
        </Alert>
      )}
      {hasUncertainLetters && (
        <Alert>
          <CircleAlertIcon aria-hidden />
          This file uses an older text format. Check that letters such as é and ü look right.
        </Alert>
      )}
      {!isUpdate && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>Calendar name</Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={MAX_CALENDAR_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      )}
      {updates.length > 0 && (
        <div className="flex items-center gap-3">
          <Checkbox
            id={`${id}-all`}
            checked={update.size === updates.length || (update.size > 0 && "indeterminate")}
            onCheckedChange={(checked) =>
              setUpdate(new Set(checked === true ? updates.map(uidOf) : []))
            }
          />
          <Label htmlFor={`${id}-all`}>Select all</Label>
          <span className="ml-auto text-sm text-muted-foreground tabular-nums" role="status">
            {count} selected
          </span>
        </div>
      )}
      <div
        // Reachable with the keyboard, because it scrolls on its own.
        tabIndex={0}
        role="region"
        aria-label="Events in the file"
        // `relative` keeps the checkboxes' hidden inputs in here. Otherwise they stretch the dialog.
        className="relative flex max-h-[50vh] flex-col gap-4 overflow-y-auto rounded-md border border-border p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Rows rows={updates} ticked={update} onChange={setUpdate} />
        {deleted.length > 0 && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              You deleted these before. Tick one to bring it back.
            </p>
            <Rows rows={deleted} ticked={restore} onChange={setRestore} />
          </div>
        )}
        <Problems problems={problems} />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={count === 0} aria-busy={isPending}>
          {isPending && <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />}
          {isUpdate
            ? `Apply ${count} ${count === 1 ? "change" : "changes"}`
            : `Import ${count} ${count === 1 ? "event" : "events"}`}
        </Button>
      </DialogFooter>
    </form>
  );
}

const uidOf = (row: PreviewRow) => row.icsUid;

function Rows({
  rows,
  ticked,
  onChange,
}: {
  rows: PreviewRow[];
  ticked: ReadonlySet<string>;
  onChange: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
}) {
  const toggle = useCallback(
    (icsUid: string, isTicked: boolean) =>
      onChange((current) => {
        const next = new Set(current);
        if (isTicked) next.add(icsUid);
        else next.delete(icsUid);
        return next;
      }),
    [onChange],
  );
  if (rows.length === 0) return null;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <Row key={row.icsUid} row={row} isTicked={ticked.has(row.icsUid)} onToggle={toggle} />
      ))}
    </ul>
  );
}

/** Remembered, because a file can have 5,000 rows and ticking one should only draw that one. */
const Row = memo(function Row({
  row,
  isTicked,
  onToggle,
}: {
  row: PreviewRow;
  isTicked: boolean;
  onToggle: (icsUid: string, isTicked: boolean) => void;
}) {
  const id = useId();
  const { label, icon: Icon, variant } = KINDS[row.kind];
  return (
    <li className="flex items-start gap-3">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={isTicked}
        aria-describedby={`${id}-details`}
        onCheckedChange={(checked) => onToggle(row.icsUid, checked === true)}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Label htmlFor={id} dir="auto" className="break-words">
          {row.title}
        </Label>
        <p
          id={`${id}-details`}
          className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground tabular-nums"
        >
          <Badge variant={variant}>
            <Icon aria-hidden />
            {label}
          </Badge>
          <span>
            {row.when}
            {row.previousWhen && ` (was ${row.previousWhen})`}
          </span>
          {row.repeats && (
            <span className="flex items-center gap-1.5">
              <RepeatIcon aria-hidden className="size-3.5" />
              Repeats
            </span>
          )}
        </p>
      </div>
    </li>
  );
});

function Problems({ problems }: { problems: UploadPreview["problems"] }) {
  if (problems.length === 0) return null;
  return (
    <section aria-label="Problems in the file" className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        <CircleAlertIcon aria-hidden className="size-4" />
        {problems.length} {problems.length === 1 ? "event has" : "events have"} a problem
      </h3>
      <ul className="flex flex-col gap-1.5 text-sm text-muted-foreground">
        {problems.map(({ title, message }, index) => (
          // Two broken events can have the same title and problem, and the list never changes.
          <li key={index} className="break-words">
            {title}: {message}
          </li>
        ))}
      </ul>
    </section>
  );
}
