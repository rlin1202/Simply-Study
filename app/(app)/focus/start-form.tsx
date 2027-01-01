import { LoaderCircleIcon, PlayIcon } from "lucide-react";
import { useId, useState } from "react";

import { FocusAlertFields } from "@/components/focus-alert-fields";
import { FocusLengthFields, useLengthFields } from "@/components/focus-length-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import type { FocusPlan, FocusTaskOption, ReadyToResumeNote } from "@/db/queries/focus";
import { changedFields } from "@/lib/changed-fields";
import type { FocusLengths } from "@/lib/focus/lengths";
import type { FocusNoteOption } from "@/lib/focus/note-options";
import type { WeekGroup } from "@/lib/focus/week";

import { LinkSelect } from "./link-select";
import { WeekTasks } from "./week-tasks";

type Kind = "countdown" | "flowtime";
const KINDS: { value: Kind; label: string }[] = [
  { value: "countdown", label: "Countdown" },
  { value: "flowtime", label: "Flowtime" },
];

export function StartForm({
  problem,
  note,
  taskOptions,
  noteOptions,
  week,
  lengths,
  isPending,
  onStart,
}: {
  /** Why the session didn't start. It is shown at the button, because the top can be out of view. */
  problem?: React.ReactNode;
  note: ReadyToResumeNote | null;
  taskOptions: FocusTaskOption[];
  noteOptions: FocusNoteOption[];
  week: WeekGroup[];
  /** What the lengths start with. */
  lengths: FocusLengths;
  isPending: boolean;
  onStart: (plan: FocusPlan, noteId: string | null) => void;
}) {
  const id = useId();
  const [taskId, setTaskId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("countdown");
  const lengthFields = useLengthFields(lengths);
  // Next.js keeps this page while the student changes the lengths in the settings.
  const [filledWith, setFilledWith] = useState(lengths);
  if (Object.keys(changedFields(filledWith, lengths)).length > 0) {
    setFilledWith(lengths);
    lengthFields.fill(lengths);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    // The button stays enabled, because disabling it would drop the keyboard focus.
    if (isPending) return;
    const chosen = kind === "flowtime" ? ({ isFlowtime: true } as const) : lengthFields.read();
    if (chosen) onStart({ taskId: listed(taskOptions, taskId), ...chosen }, listed(noteOptions, noteId));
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
              <Segmented label="Kind of timer" options={KINDS} value={kind} onChange={setKind} />
              {kind === "flowtime" && (
                <p className="text-sm text-muted-foreground">
                  The time counts up. Take a break when you need one, and end when you are done.
                </p>
              )}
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
              {kind === "countdown" && <FocusLengthFields state={lengthFields} />}
              {problem}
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
