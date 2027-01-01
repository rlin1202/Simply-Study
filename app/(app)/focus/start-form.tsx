import { LoaderCircleIcon, PlayIcon } from "lucide-react";
import { useId, useState } from "react";
import { flushSync } from "react-dom";

import { FieldError } from "@/components/field-error";
import { FocusAlertFields } from "@/components/focus-alert-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FocusPlan, FocusTaskOption, ReadyToResumeNote } from "@/db/queries/focus";
import { isValidMinutes, MINUTE_RANGES } from "@/lib/focus/limits";
import type { FocusNoteOption } from "@/lib/focus/note-options";
import type { WeekGroup } from "@/lib/focus/week";

import { LinkSelect } from "./link-select";
import { WeekTasks } from "./week-tasks";

export function StartForm({
  note,
  taskOptions,
  noteOptions,
  week,
  isPending,
  onStart,
}: {
  note: ReadyToResumeNote | null;
  taskOptions: FocusTaskOption[];
  noteOptions: FocusNoteOption[];
  week: WeekGroup[];
  isPending: boolean;
  onStart: (plan: FocusPlan, noteId: string | null) => void;
}) {
  const id = useId();
  const [taskId, setTaskId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  // Kept as text, so the field can be empty while someone is typing.
  const [work, setWork] = useState("25");
  const [rest, setRest] = useState("5");
  const [showErrors, setShowErrors] = useState(false);

  // An empty field would become 0, which is outside both ranges.
  const plannedWorkMinutes = Number(work);
  const plannedBreakMinutes = Number(rest);
  const workIsValid = isValidMinutes(plannedWorkMinutes, "work");
  const breakIsValid = isValidMinutes(plannedBreakMinutes, "break");

  /** The error goes until the next try, or it would be read out at every digit. */
  function change(set: (value: string) => void, value: string) {
    set(value);
    setShowErrors(false);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    if (!workIsValid || !breakIsValid) {
      // FieldError has to see where the focus was before it moves.
      flushSync(() => setShowErrors(true));
      document.getElementById(workIsValid ? `${id}-break` : `${id}-work`)?.focus();
      return;
    }
    onStart(
      { taskId: listed(taskOptions, taskId), plannedWorkMinutes, plannedBreakMinutes },
      listed(noteOptions, noteId),
    );
  }

  return (
    <>
      {note && <ReadyToResumeCard note={note} />}
      {/* Without a set column, the longest title would decide how wide the page is. */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="text-lg font-extrabold">Start a session</h2>
            <form noValidate onSubmit={submit} className="flex flex-col gap-4">
              <LinkSelect
                id={`${id}-task`}
                label="Task (optional)"
                none="No task"
                value={listed(taskOptions, taskId)}
                options={taskOptions}
                onChange={setTaskId}
              />
              <LinkSelect
                id={`${id}-note`}
                label="Note (optional)"
                none="No note"
                value={listed(noteOptions, noteId)}
                options={noteOptions}
                onChange={setNoteId}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <MinutesField
                  id={`${id}-work`}
                  label="Work minutes"
                  phase="work"
                  value={work}
                  onChange={(value) => change(setWork, value)}
                  isInvalid={showErrors && !workIsValid}
                />
                <MinutesField
                  id={`${id}-break`}
                  label="Break minutes"
                  phase="break"
                  value={rest}
                  onChange={(value) => change(setRest, value)}
                  isInvalid={showErrors && !breakIsValid}
                />
              </div>
              <Button type="submit" size="lg" aria-busy={isPending}>
                {isPending ? (
                  <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
                ) : (
                  <PlayIcon aria-hidden />
                )}
                Start focusing
              </Button>
            </form>
          </Card>
          <Card>
            <FocusAlertFields />
          </Card>
        </div>
        <Card role="region" aria-labelledby={`${id}-week`}>
          <div className="flex flex-col gap-1">
            <h2 id={`${id}-week`} className="text-lg font-extrabold">
              This week
            </h2>
            <p className="text-sm text-muted-foreground">
              Pick a task to work on, or start without one.
            </p>
          </div>
          <WeekTasks week={week} taskId={taskId} chosenLabel="Chosen" onChoose={setTaskId} />
        </Card>
      </div>
    </>
  );
}

/** What was chosen, or null once it has disappeared from the list while this page stayed open. */
const listed = (options: { id: string }[], id: string | null) =>
  options.some((option) => option.id === id) ? id : null;

function MinutesField({
  id,
  label,
  phase,
  value,
  onChange,
  isInvalid,
}: {
  id: string;
  label: string;
  phase: keyof typeof MINUTE_RANGES;
  value: string;
  onChange: (value: string) => void;
  isInvalid: boolean;
}) {
  const { min, max } = MINUTE_RANGES[phase];
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={isInvalid}
        aria-describedby={isInvalid ? `${id}-error` : `${id}-help`}
        className="tabular-nums"
      />
      {isInvalid ? (
        <FieldError inputId={id}>{`Enter a whole number from ${min} to ${max}.`}</FieldError>
      ) : (
        <p id={`${id}-help`} className="text-xs font-medium text-muted-foreground">
          {min} to {max} minutes
        </p>
      )}
    </div>
  );
}

function ReadyToResumeCard({ note }: { note: ReadyToResumeNote }) {
  const entries = [
    { term: "Where you stopped", text: note.stoppingPointNote },
    { term: "Your first step", text: note.nextActionNote },
  ];
  return (
    <Card>
      <h2 className="text-lg font-extrabold">Pick up where you left off</h2>
      <dl className="flex flex-col gap-3 text-sm">
        {entries.map(
          ({ term, text }) =>
            text && (
              <div key={term}>
                <dt className="font-medium">{term}</dt>
                <dd className="break-words whitespace-pre-wrap text-muted-foreground">{text}</dd>
              </div>
            ),
        )}
      </dl>
    </Card>
  );
}
