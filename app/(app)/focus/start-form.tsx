import { LoaderCircleIcon, PlayIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FocusPlan, FocusTaskOption, ReadyToResumeNote } from "@/db/queries/focus";
import { isValidMinutes, MINUTE_RANGES } from "@/lib/focus/limits";

import { TaskSelect } from "./task-select";

export function StartForm({
  note,
  taskOptions,
  isPending,
  onStart,
}: {
  note: ReadyToResumeNote | null;
  taskOptions: FocusTaskOption[];
  isPending: boolean;
  onStart: (plan: FocusPlan) => void;
}) {
  const id = useId();
  const [taskId, setTaskId] = useState<string | null>(null);
  // Kept as text, so the field can be empty while someone is typing.
  const [work, setWork] = useState("25");
  const [rest, setRest] = useState("5");
  const [showErrors, setShowErrors] = useState(false);

  // An empty field would become 0, which is outside both ranges.
  const plannedWorkMinutes = Number(work);
  const plannedBreakMinutes = Number(rest);
  const workIsValid = isValidMinutes(plannedWorkMinutes, "work");
  const breakIsValid = isValidMinutes(plannedBreakMinutes, "break");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (isPending) return;
    if (!workIsValid || !breakIsValid) {
      setShowErrors(true);
      document.getElementById(workIsValid ? `${id}-break` : `${id}-work`)?.focus();
      return;
    }
    // A task can disappear from the list while this page stays open.
    const isListed = taskOptions.some((task) => task.id === taskId);
    onStart({ taskId: isListed ? taskId : null, plannedWorkMinutes, plannedBreakMinutes });
  }

  return (
    <>
      {note && <ReadyToResumeCard note={note} />}
      <Card>
        <h2 className="text-lg font-semibold">Start a session</h2>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <TaskSelect
            id={`${id}-task`}
            taskId={taskId}
            options={taskOptions}
            onChange={setTaskId}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <MinutesField
              id={`${id}-work`}
              label="Work minutes"
              phase="work"
              value={work}
              onChange={setWork}
              isInvalid={showErrors && !workIsValid}
            />
            <MinutesField
              id={`${id}-break`}
              label="Break minutes"
              phase="break"
              value={rest}
              onChange={setRest}
              isInvalid={showErrors && !breakIsValid}
            />
          </div>
          <Button type="submit" size="lg" disabled={isPending} aria-busy={isPending}>
            {isPending ? (
              <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <PlayIcon aria-hidden />
            )}
            Start focusing
          </Button>
        </form>
      </Card>
    </>
  );
}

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
        aria-describedby={`${id}-help`}
        className="tabular-nums"
      />
      <p
        id={`${id}-help`}
        className={`text-xs font-medium ${isInvalid ? "text-status-danger" : "text-muted-foreground"}`}
      >
        {isInvalid ? `Enter a whole number from ${min} to ${max}.` : `${min} to ${max} minutes`}
      </p>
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
      <h2 className="text-lg font-semibold">Pick up where you left off</h2>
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
